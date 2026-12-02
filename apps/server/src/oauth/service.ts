import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { type AgentGrant, ulid } from '@dingen/core'
import { and, eq, isNull, lt } from 'drizzle-orm'
import { type AgentService, sha256 } from '../agents/service.js'
import type { Db } from '../db.js'
import { agents, oauthClients, oauthTokens, users } from '../schema.js'
import { type ClientDocument, type FetchDocument, isDocumentClientId } from './document.js'

/**
 * OAuth 2.1 for the MCP server (spec/mcp-oauth-draft.md). Dingen is its own
 * authorization server; a connection is an agent with the grants the user
 * chose on the consent screen. Only hashes of codes and tokens are stored.
 */

export const CODE_PREFIX = 'dgc_'
export const ACCESS_PREFIX = 'dga_'
export const REFRESH_PREFIX = 'dgr_'

/** How long things live, in milliseconds. */
export const CODE_TTL = 60 * 1000
export const ACCESS_TTL = 60 * 60 * 1000
/** A connection not used for this long expires: each refresh moves it on. */
export const REFRESH_TTL = 90 * 24 * 60 * 60 * 1000
/** A pending authorization request waits this long for the user's answer. */
export const REQUEST_TTL = 10 * 60 * 1000
/** A registration that never led to a consent is removed after this. */
export const UNUSED_CLIENT_TTL = 24 * 60 * 60 * 1000
export const MAX_UNUSED_CLIENTS = 50
/** A client document is fetched again after this. */
export const DOCUMENT_TTL = 60 * 60 * 1000

export interface OAuthClient {
  id: string
  kind: 'registered' | 'document'
  name: string
  redirectUris: string[]
}

/** What the consent screen shows; the host is what to trust, not the name. */
export interface PendingRequest {
  id: string
  client: OAuthClient
  /** The host the answer goes to (from the redirect URI). */
  redirectHost: string
  /** The redirect goes to this computer (localhost or 127.0.0.1). */
  loopback: boolean
  /** For a client known by its document: the host of its `client_id` URL. */
  clientHost: string | null
  redirectUri: string
  state: string | null
  codeChallenge: string
  expiresAt: number
}

export type AuthorizeResult =
  | { ok: true; request: PendingRequest }
  /** Shown as a page; never a redirect, because the redirect URI is not trusted. */
  | { ok: false; page: string }
  /** Sent back to the client's (checked) redirect URI. */
  | { ok: false; redirect: string }

export interface TokenResponse {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

export type TokenError = { error: string; error_description?: string; status: 400 | 401 }

export const SCOPE = 'dingen'

export interface OAuthOptions {
  /** DINGEN_PUBLIC_URL without a path: the issuer. */
  issuer: string
  fetchDocument: FetchDocument
  now?: () => number
}

const iso = (ms: number) => new Date(ms).toISOString()

/** The S256 PKCE challenge of a verifier (RFC 7636). */
export function s256(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

function sameText(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** A redirect URI a client may register: https, or http on a loopback address. */
export function allowedRedirect(uri: string): boolean {
  let url: URL
  try {
    url = new URL(uri)
  } catch {
    return false
  }
  if (url.hash || url.username || url.password) return false
  if (url.protocol === 'https:') return true
  return url.protocol === 'http:' && isLoopbackHost(url.hostname)
}

export function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

/**
 * Exact match, except the port of a loopback redirect, which a native client
 * picks per sign-in (OAuth 2.1 §8.4.2).
 */
export function matchesRedirect(registered: string[], uri: string): boolean {
  if (registered.includes(uri)) return true
  let url: URL
  try {
    url = new URL(uri)
  } catch {
    return false
  }
  if (url.protocol !== 'http:' || !isLoopbackHost(url.hostname)) return false
  return registered.some((r) => {
    try {
      const reg = new URL(r)
      return (
        reg.protocol === 'http:' &&
        reg.hostname === url.hostname &&
        reg.pathname === url.pathname &&
        reg.search === url.search
      )
    } catch {
      return false
    }
  })
}

export class OAuthService {
  readonly issuer: string
  /** The protected resource: the MCP endpoint. */
  readonly resource: string
  private readonly pending = new Map<string, PendingRequest>()
  private readonly now: () => number

  constructor(
    private readonly db: Db,
    private readonly agentService: AgentService,
    private readonly options: OAuthOptions,
  ) {
    this.issuer = options.issuer
    this.resource = `${options.issuer}/mcp`
    this.now = options.now ?? Date.now
  }

  /** Dynamic client registration (RFC 7591), public clients only. */
  register(input: { name: string; redirectUris: string[] }): OAuthClient | 'too_many' {
    this.purge()
    const unused = this.db
      .select({ id: oauthClients.id })
      .from(oauthClients)
      .where(and(eq(oauthClients.kind, 'registered'), isNull(oauthClients.consentedAt)))
      .all()
    if (unused.length >= MAX_UNUSED_CLIENTS) return 'too_many'
    const client: OAuthClient = {
      id: `dgclient_${ulid()}`,
      kind: 'registered',
      name: input.name,
      redirectUris: input.redirectUris,
    }
    this.db
      .insert(oauthClients)
      .values({
        id: client.id,
        kind: 'registered',
        name: client.name,
        redirectUris: JSON.stringify(client.redirectUris),
        createdAt: iso(this.now()),
      })
      .run()
    return client
  }

  /** A registered client, or one known by its metadata document (fetched, cached an hour). */
  async client(id: string): Promise<OAuthClient | null> {
    const row = this.db.select().from(oauthClients).where(eq(oauthClients.id, id)).get()
    const fresh =
      row && (row.kind === 'registered' || this.now() - Date.parse(row.createdAt) < DOCUMENT_TTL)
    if (row && fresh) {
      return {
        id: row.id,
        kind: row.kind,
        name: row.name,
        redirectUris: JSON.parse(row.redirectUris) as string[],
      }
    }
    if (!isDocumentClientId(id)) return null
    let doc: ClientDocument
    try {
      doc = await this.options.fetchDocument(id)
    } catch {
      return null
    }
    if (doc.client_id !== id) return null
    const redirectUris = (doc.redirect_uris ?? []).filter(allowedRedirect)
    if (redirectUris.length === 0) return null
    const client: OAuthClient = {
      id,
      kind: 'document',
      name: (doc.client_name ?? new URL(id).host).slice(0, 100),
      redirectUris,
    }
    const values = {
      kind: 'document' as const,
      name: client.name,
      redirectUris: JSON.stringify(redirectUris),
      createdAt: iso(this.now()),
    }
    this.db
      .insert(oauthClients)
      .values({ id, ...values })
      .onConflictDoUpdate({ target: oauthClients.id, set: values })
      .run()
    return client
  }

  /** Checks an authorization request; on success it waits for the user's answer. */
  async authorize(query: Record<string, string | undefined>): Promise<AuthorizeResult> {
    this.purge()
    const clientId = query.client_id ?? ''
    const redirectUri = query.redirect_uri ?? ''
    const client = clientId ? await this.client(clientId) : null
    if (!client) return { ok: false, page: 'unknown_client' }
    if (!redirectUri || !matchesRedirect(client.redirectUris, redirectUri))
      return { ok: false, page: 'invalid_redirect_uri' }
    // From here on errors go back to the client.
    const back = (error: string) => {
      const url = new URL(redirectUri)
      url.searchParams.set('error', error)
      if (query.state) url.searchParams.set('state', query.state)
      url.searchParams.set('iss', this.issuer)
      return { ok: false as const, redirect: url.toString() }
    }
    if (query.response_type !== 'code') return back('unsupported_response_type')
    if (
      query.code_challenge_method !== 'S256' ||
      !/^[A-Za-z0-9_-]{43}$/.test(query.code_challenge ?? '')
    )
      return back('invalid_request')
    if (query.resource !== undefined && query.resource.replace(/\/+$/, '') !== this.resource)
      return back('invalid_target')
    if (query.scope !== undefined && !query.scope.split(' ').every((s) => s === '' || s === SCOPE))
      return back('invalid_scope')
    const url = new URL(redirectUri)
    const request: PendingRequest = {
      id: randomBytes(24).toString('base64url'),
      client,
      redirectHost: url.host,
      loopback: isLoopbackHost(url.hostname),
      clientHost: client.kind === 'document' ? new URL(client.id).host : null,
      redirectUri,
      state: query.state ?? null,
      codeChallenge: query.code_challenge as string,
      expiresAt: this.now() + REQUEST_TTL,
    }
    this.pending.set(request.id, request)
    return { ok: true, request }
  }

  /** A pending request, for the consent screen. */
  request(id: string): PendingRequest | null {
    const request = this.pending.get(id)
    if (!request || request.expiresAt <= this.now()) return null
    return request
  }

  /**
   * The user's answer. Allow makes the agent and a code; both answers end the
   * request. Returns where the browser goes next.
   */
  answer(
    userId: string,
    requestId: string,
    answer: { allow: false } | { allow: true; grants: AgentGrant[] },
  ): { redirect: string } | null {
    const request = this.request(requestId)
    if (!request) return null
    this.pending.delete(requestId)
    const url = new URL(request.redirectUri)
    if (request.state !== null) url.searchParams.set('state', request.state)
    url.searchParams.set('iss', this.issuer)
    if (!answer.allow) {
      url.searchParams.set('error', 'access_denied')
      return { redirect: url.toString() }
    }
    const { agent } = this.agentService.createConnection(userId, {
      name: (request.clientHost ?? request.redirectHost).slice(0, 100),
      icon: 'bot',
      color: 'gray',
      grants: answer.grants,
      oauthClientId: request.client.id,
    })
    this.db
      .update(oauthClients)
      .set({ consentedAt: iso(this.now()) })
      .where(and(eq(oauthClients.id, request.client.id), isNull(oauthClients.consentedAt)))
      .run()
    const code = CODE_PREFIX + randomBytes(32).toString('base64url')
    this.insertToken(code, 'code', agent.id, request.client.id, this.now() + CODE_TTL, {
      redirectUri: request.redirectUri,
      codeChallenge: request.codeChallenge,
    })
    url.searchParams.set('code', code)
    return { redirect: url.toString() }
  }

  /** `grant_type=authorization_code`. */
  exchangeCode(form: Record<string, string | undefined>): TokenResponse | TokenError {
    const code = form.code ?? ''
    const row = code ? this.row(code, 'code') : undefined
    if (!row || !form.client_id || row.clientId !== form.client_id)
      return { error: 'invalid_grant', status: 400 }
    if (row.usedAt) {
      // A code used twice: someone else has it. End the connection it made.
      this.revokeConnection(row.agentId)
      return { error: 'invalid_grant', status: 400 }
    }
    this.markUsed(row.hash)
    if (Date.parse(row.expiresAt) <= this.now()) return { error: 'invalid_grant', status: 400 }
    if (form.redirect_uri !== row.redirectUri) return { error: 'invalid_grant', status: 400 }
    const verifier = form.code_verifier ?? ''
    if (
      !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) ||
      !sameText(s256(verifier), row.codeChallenge ?? '')
    )
      return { error: 'invalid_grant', status: 400 }
    if (form.resource !== undefined && form.resource.replace(/\/+$/, '') !== this.resource)
      return { error: 'invalid_target', status: 400 }
    if (!this.liveAgent(row.agentId)) return { error: 'invalid_grant', status: 400 }
    return this.issuePair(row.agentId, row.clientId)
  }

  /** `grant_type=refresh_token`; the refresh token rotates. */
  refresh(form: Record<string, string | undefined>): TokenResponse | TokenError {
    const token = form.refresh_token ?? ''
    const row = token ? this.row(token, 'refresh') : undefined
    if (!row || !form.client_id || row.clientId !== form.client_id)
      return { error: 'invalid_grant', status: 400 }
    if (row.usedAt) {
      // Reuse of a rotated refresh token: it was stolen, or the client was. End the connection.
      this.revokeConnection(row.agentId)
      return { error: 'invalid_grant', status: 400 }
    }
    if (Date.parse(row.expiresAt) <= this.now() || !this.liveAgent(row.agentId))
      return { error: 'invalid_grant', status: 400 }
    if (form.resource !== undefined && form.resource.replace(/\/+$/, '') !== this.resource)
      return { error: 'invalid_target', status: 400 }
    this.markUsed(row.hash)
    return this.issuePair(row.agentId, row.clientId)
  }

  /** RFC 7009: ends the connection a token belongs to; unknown tokens are fine. */
  revokeToken(token: string, clientId: string | undefined): void {
    const row = this.db
      .select()
      .from(oauthTokens)
      .where(eq(oauthTokens.hash, sha256(token)))
      .get()
    if (!row || row.kind === 'code' || (clientId !== undefined && clientId !== row.clientId)) return
    this.revokeConnection(row.agentId)
  }

  /** An access token for this resource: its user, agent and grants; null when not valid. */
  resolveAccess(token: string): { userId: string; agentId: string; grants: AgentGrant[] } | null {
    if (!token.startsWith(ACCESS_PREFIX)) return null
    const row = this.row(token, 'access')
    if (!row || row.resource !== this.resource || Date.parse(row.expiresAt) <= this.now())
      return null
    const agent = this.liveAgent(row.agentId)
    if (!agent) return null
    this.agentService.touch(agent.id)
    return { userId: agent.userId, agentId: agent.id, grants: this.agentService.grantsOf(agent.id) }
  }

  /** Drops what has run out: requests, codes, tokens, unused registrations and stale documents. */
  purge(): void {
    const now = this.now()
    for (const [id, r] of this.pending) if (r.expiresAt <= now) this.pending.delete(id)
    // A connection whose code was never exchanged has no use: revoke its agent.
    const stale = this.db
      .select({ agentId: oauthTokens.agentId })
      .from(oauthTokens)
      .where(
        and(
          eq(oauthTokens.kind, 'code'),
          isNull(oauthTokens.usedAt),
          lt(oauthTokens.expiresAt, iso(now)),
        ),
      )
      .all()
    for (const { agentId } of stale) {
      const others = this.db
        .select({ hash: oauthTokens.hash })
        .from(oauthTokens)
        .where(and(eq(oauthTokens.agentId, agentId), eq(oauthTokens.kind, 'refresh')))
        .get()
      if (!others) this.revokeConnection(agentId)
    }
    this.db
      .delete(oauthTokens)
      .where(lt(oauthTokens.expiresAt, iso(now)))
      .run()
    this.db
      .delete(oauthClients)
      .where(
        and(
          eq(oauthClients.kind, 'registered'),
          isNull(oauthClients.consentedAt),
          lt(oauthClients.createdAt, iso(now - UNUSED_CLIENT_TTL)),
        ),
      )
      .run()
    this.db
      .delete(oauthClients)
      .where(
        and(eq(oauthClients.kind, 'document'), lt(oauthClients.createdAt, iso(now - DOCUMENT_TTL))),
      )
      .run()
  }

  private issuePair(agentId: string, clientId: string): TokenResponse {
    const now = this.now()
    const access = ACCESS_PREFIX + randomBytes(32).toString('base64url')
    const refresh = REFRESH_PREFIX + randomBytes(32).toString('base64url')
    this.insertToken(access, 'access', agentId, clientId, now + ACCESS_TTL)
    this.insertToken(refresh, 'refresh', agentId, clientId, now + REFRESH_TTL)
    this.agentService.touch(agentId)
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_TTL / 1000,
      refresh_token: refresh,
      scope: SCOPE,
    }
  }

  private insertToken(
    secret: string,
    kind: 'code' | 'access' | 'refresh',
    agentId: string,
    clientId: string,
    expiresAt: number,
    extra: { redirectUri?: string; codeChallenge?: string } = {},
  ): void {
    this.db
      .insert(oauthTokens)
      .values({
        hash: sha256(secret),
        kind,
        agentId,
        clientId,
        resource: this.resource,
        redirectUri: extra.redirectUri ?? null,
        codeChallenge: extra.codeChallenge ?? null,
        createdAt: iso(this.now()),
        expiresAt: iso(expiresAt),
      })
      .run()
  }

  private row(secret: string, kind: 'code' | 'access' | 'refresh') {
    return this.db
      .select()
      .from(oauthTokens)
      .where(and(eq(oauthTokens.hash, sha256(secret)), eq(oauthTokens.kind, kind)))
      .get()
  }

  private markUsed(hash: string): void {
    this.db
      .update(oauthTokens)
      .set({ usedAt: iso(this.now()) })
      .where(eq(oauthTokens.hash, hash))
      .run()
  }

  private liveAgent(agentId: string) {
    // A blocked account gets no tokens and its tokens resolve to nobody.
    return this.db
      .select({ id: agents.id, userId: agents.userId })
      .from(agents)
      .innerJoin(users, eq(users.id, agents.userId))
      .where(and(eq(agents.id, agentId), isNull(agents.revokedAt), isNull(users.blockedAt)))
      .get()
  }

  /** Revokes the agent (as "Revoke" in Settings does) and deletes its codes and tokens. */
  private revokeConnection(agentId: string): void {
    const agent = this.liveAgent(agentId)
    if (agent) this.agentService.revoke(agent.userId, agentId)
    this.db.delete(oauthTokens).where(eq(oauthTokens.agentId, agentId)).run()
  }
}
