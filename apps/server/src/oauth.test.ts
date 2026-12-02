import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp, oauthIssuer } from './app.js'
import { openDatabase } from './db.js'
import { isDocumentClientId, isPublicAddress } from './oauth/document.js'
import { matchesRedirect, s256 } from './oauth/service.js'
import { users } from './schema.js'

const ISSUER = 'https://dingen.test'
const CLAUDE_CODE = 'https://claude.ai/oauth/claude-code-client-metadata'
const documents: Record<string, unknown> = {
  [CLAUDE_CODE]: {
    client_id: CLAUDE_CODE,
    client_name: 'Claude Code',
    redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'],
    token_endpoint_auth_method: 'none',
  },
  'https://evil.test/claims-to-be-claude': {
    client_id: 'https://claude.ai/oauth/claude-code-client-metadata',
    redirect_uris: ['https://evil.test/cb'],
  },
}
let fetched = 0

const database = openDatabase(':memory:')
const app = createApp({
  db: database.db,
  version: 'test',
  sqliteVersion: database.sqliteVersion,
  publicUrl: ISSUER,
  fetchDocument: async (url) => {
    fetched++
    const doc = documents[url]
    if (!doc) throw new Error('not found')
    return doc as never
  },
})
afterAll(() => database.close())

const url = (path: string) => `${ISSUER}${path}`

async function owner(): Promise<string> {
  const body = JSON.stringify({ email: 'eigenaar@test.nl', password: 'wachtwoord123' })
  const headers = { 'content-type': 'application/json' }
  const reg = await app.request('/api/auth/register', { method: 'POST', headers, body })
  return (
    reg.headers.get('set-cookie') ??
    (await app.request('/api/auth/login', { method: 'POST', headers, body })).headers.get(
      'set-cookie',
    ) ??
    ''
  )
}

async function register(redirect = 'https://claude.ai/api/mcp/auth_callback'): Promise<string> {
  const res = await app.request(url('/oauth/register'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Claude', redirect_uris: [redirect] }),
  })
  expect(res.status).toBe(201)
  return ((await res.json()) as { client_id: string }).client_id
}

function pkce() {
  const verifier = randomBytes(32).toString('base64url')
  return { verifier, challenge: s256(verifier) }
}

async function authorize(params: Record<string, string>): Promise<Response> {
  return app.request(url(`/oauth/authorize?${new URLSearchParams(params)}`))
}

/** Signs in through the whole flow and returns the tokens. */
async function connect(
  options: { clientId?: string; redirect?: string; grants?: unknown[] } = {},
): Promise<{ access: string; refresh: string; clientId: string; agentId: string }> {
  const redirect = options.redirect ?? 'https://claude.ai/api/mcp/auth_callback'
  const clientId = options.clientId ?? (await register(redirect))
  const { verifier, challenge } = pkce()
  const auth = await authorize({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirect,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'abc',
    resource: url('/mcp'),
  })
  expect(auth.status).toBe(302)
  const location = new URL(auth.headers.get('location') as string, ISSUER)
  expect(location.pathname).toBe('/connect')
  const requestId = location.searchParams.get('request') as string
  const cookie = await owner()
  const answer = await app.request(`/api/oauth/requests/${requestId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({
      allow: true,
      grants: options.grants ?? [{ scope: 'all', level: 'edit' }],
    }),
  })
  expect(answer.status).toBe(200)
  const back = new URL(((await answer.json()) as { redirect: string }).redirect)
  expect(back.searchParams.get('state')).toBe('abc')
  expect(back.searchParams.get('iss')).toBe(ISSUER)
  const tokens = await token({
    grant_type: 'authorization_code',
    code: back.searchParams.get('code') as string,
    redirect_uri: redirect,
    client_id: clientId,
    code_verifier: verifier,
    resource: url('/mcp'),
  })
  expect(tokens.status).toBe(200)
  const body = (await tokens.json()) as { access_token: string; refresh_token: string }
  const agents = (await (await app.request('/api/agents', { headers: { cookie } })).json()) as {
    agents: { id: string; connection: { clientId: string } | null }[]
  }
  const agent = agents.agents.filter((a) => a.connection?.clientId === clientId).at(-1)
  return {
    access: body.access_token,
    refresh: body.refresh_token,
    clientId,
    agentId: agent?.id as string,
  }
}

function token(fields: Record<string, string>): Promise<Response> {
  return app.request(url('/oauth/token'), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  })
}

function listTools(access: string): Promise<Response> {
  return app.request('/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${access}`,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  })
}

describe('discovery', () => {
  it('publishes resource and server metadata from DINGEN_PUBLIC_URL', async () => {
    for (const path of [
      '/.well-known/oauth-protected-resource/mcp',
      '/.well-known/oauth-protected-resource',
    ]) {
      const res = await app.request(path)
      expect(await res.json()).toMatchObject({
        resource: `${ISSUER}/mcp`,
        authorization_servers: [ISSUER],
      })
    }
    // Another Host header changes nothing.
    const other = await app.request('http://elders.test/.well-known/oauth-authorization-server')
    expect(await other.json()).toMatchObject({
      issuer: ISSUER,
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    })
  })

  it('answers /mcp without a token with 401 and the challenge', async () => {
    const res = await app.request('/mcp', { method: 'POST' })
    expect(res.status).toBe(401)
    expect(res.headers.get('www-authenticate')).toBe(
      `Bearer resource_metadata="${ISSUER}/.well-known/oauth-protected-resource/mcp", scope="dingen"`,
    )
  })

  it('is off without an https public address at the root', async () => {
    expect(oauthIssuer(null)).toBeNull()
    expect(oauthIssuer('http://dingen.example.com')).toBeNull()
    expect(oauthIssuer('https://example.com/dingen')).toBeNull()
    expect(oauthIssuer('https://dingen.example.com/')).toBe('https://dingen.example.com')
    expect(oauthIssuer('http://localhost:8080')).toBe('http://localhost:8080')
    const db = openDatabase(':memory:')
    const plain = createApp({ db: db.db, version: 'test', sqliteVersion: db.sqliteVersion })
    expect((await plain.request('/.well-known/oauth-authorization-server')).status).toBe(404)
    const mcp = await plain.request('/mcp', { method: 'POST' })
    expect(mcp.status).toBe(401)
    expect(mcp.headers.get('www-authenticate')).toBeNull()
    db.close()
  })
})

describe('the whole flow', () => {
  it('connects as an agent with the chosen grants and uses /mcp, nothing else', async () => {
    const { access, agentId } = await connect()
    expect(agentId).toBeTruthy()
    const res = await listTools(access)
    expect(res.status).toBe(200)
    expect(await res.text()).toContain('create_task')
    // The access token is for /mcp only.
    const api = await app.request('/api/sync/snapshot', {
      headers: { authorization: `Bearer ${access}` },
    })
    expect(api.status).toBe(401)
  })

  it('rotates the refresh token, and a reused one ends the connection', async () => {
    const first = await connect()
    const next = await token({
      grant_type: 'refresh_token',
      refresh_token: first.refresh,
      client_id: first.clientId,
    })
    expect(next.status).toBe(200)
    const pair = (await next.json()) as { access_token: string; refresh_token: string }
    expect(pair.refresh_token).not.toBe(first.refresh)
    expect((await listTools(pair.access_token)).status).toBe(200)
    const reused = await token({
      grant_type: 'refresh_token',
      refresh_token: first.refresh,
      client_id: first.clientId,
    })
    expect(reused.status).toBe(400)
    expect(await reused.json()).toEqual({ error: 'invalid_grant' })
    expect((await listTools(pair.access_token)).status).toBe(401)
  })

  it('stops at once when the agent is revoked in Settings', async () => {
    const { access, agentId } = await connect()
    const cookie = await owner()
    const del = await app.request(`/api/agents/${agentId}`, {
      method: 'DELETE',
      headers: { cookie },
    })
    expect(del.status).toBe(200)
    expect((await listTools(access)).status).toBe(401)
  })

  it('a blocked account gets no tokens, and gets them again once unblocked', async () => {
    const { access, refresh, clientId } = await connect()
    const block = (at: string | null) =>
      database.db
        .update(users)
        .set({ blockedAt: at })
        .where(eq(users.email, 'eigenaar@test.nl'))
        .run()
    block(new Date().toISOString())
    try {
      expect((await listTools(access)).status).toBe(401)
      const refused = await token({
        grant_type: 'refresh_token',
        refresh_token: refresh,
        client_id: clientId,
      })
      expect(refused.status).toBe(400)
      expect(await refused.json()).toEqual({ error: 'invalid_grant' })
    } finally {
      block(null)
    }
    expect((await listTools(access)).status).toBe(200)
  })

  it('a connection has no token to renew in Settings', async () => {
    const { agentId } = await connect()
    const cookie = await owner()
    const res = await app.request(`/api/agents/${agentId}/token`, {
      method: 'POST',
      headers: { cookie },
    })
    expect(res.status).toBe(404)
  })

  it('works with a client known by its metadata document, on any loopback port', async () => {
    const before = fetched
    const { access } = await connect({
      clientId: CLAUDE_CODE,
      redirect: 'http://127.0.0.1:53114/callback',
    })
    expect(fetched).toBe(before + 1)
    expect((await listTools(access)).status).toBe(200)
  })
})

describe('refusals', () => {
  it('shows an error page, never a redirect, for an unknown client or redirect URI', async () => {
    const clientId = await register()
    const { challenge } = pkce()
    const wrong = await authorize({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: 'https://evil.test/cb',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })
    expect(wrong.status).toBe(400)
    expect(wrong.headers.get('location')).toBeNull()
    expect(wrong.headers.get('x-frame-options')).toBe('DENY')
    const unknown = await authorize({ response_type: 'code', client_id: 'nobody' })
    expect(unknown.status).toBe(400)
    // A document whose client_id is not its own URL is not used.
    const liar = await authorize({
      response_type: 'code',
      client_id: 'https://evil.test/claims-to-be-claude',
      redirect_uri: 'https://evil.test/cb',
    })
    expect(liar.status).toBe(400)
  })

  it('sends errors in a valid request back to the client: no PKCE, plain PKCE, a wrong resource', async () => {
    const redirect = 'https://claude.ai/api/mcp/auth_callback'
    const clientId = await register(redirect)
    const { challenge } = pkce()
    const base = { response_type: 'code', client_id: clientId, redirect_uri: redirect, state: 's' }
    for (const [params, error] of [
      [{}, 'invalid_request'],
      [{ code_challenge: challenge, code_challenge_method: 'plain' }, 'invalid_request'],
      [
        {
          code_challenge: challenge,
          code_challenge_method: 'S256',
          resource: 'https://other.test/mcp',
        },
        'invalid_target',
      ],
    ] as const) {
      const res = await authorize({ ...base, ...params })
      expect(res.status).toBe(302)
      const back = new URL(res.headers.get('location') as string)
      expect(back.origin + back.pathname).toBe(redirect)
      expect(back.searchParams.get('error')).toBe(error)
      expect(back.searchParams.get('state')).toBe('s')
    }
  })

  it('refuses a code with the wrong verifier, and a code used twice ends the connection', async () => {
    const redirect = 'https://claude.ai/api/mcp/auth_callback'
    const clientId = await register(redirect)
    const { verifier, challenge } = pkce()
    const auth = await authorize({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirect,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })
    const requestId = new URL(auth.headers.get('location') as string, ISSUER).searchParams.get(
      'request',
    ) as string
    const cookie = await owner()
    const answer = await app.request(`/api/oauth/requests/${requestId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ allow: true, grants: [{ scope: 'inbox', level: 'read' }] }),
    })
    const code = new URL(((await answer.json()) as { redirect: string }).redirect).searchParams.get(
      'code',
    ) as string
    const fields = {
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirect,
      client_id: clientId,
    }
    const wrong = await token({ ...fields, code_verifier: pkce().verifier })
    expect(wrong.status).toBe(400)
    // The wrong try used the code up.
    const again = await token({ ...fields, code_verifier: verifier })
    expect(again.status).toBe(400)
  })

  it('denying sends access_denied back and makes no agent', async () => {
    const redirect = 'https://claude.ai/api/mcp/auth_callback'
    const clientId = await register(redirect)
    const auth = await authorize({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirect,
      code_challenge: pkce().challenge,
      code_challenge_method: 'S256',
    })
    const requestId = new URL(auth.headers.get('location') as string, ISSUER).searchParams.get(
      'request',
    ) as string
    const cookie = await owner()
    const shown = await app.request(`/api/oauth/requests/${requestId}`, { headers: { cookie } })
    expect(await shown.json()).toMatchObject({ redirectHost: 'claude.ai', loopback: false })
    const answer = await app.request(`/api/oauth/requests/${requestId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ allow: false }),
    })
    const back = new URL(((await answer.json()) as { redirect: string }).redirect)
    expect(back.searchParams.get('error')).toBe('access_denied')
    expect(back.searchParams.get('code')).toBeNull()
  })

  it('the consent calls need a browser session, not a token', async () => {
    const { access } = await connect()
    const res = await app.request('/api/oauth/requests/x', {
      headers: { authorization: `Bearer ${access}` },
    })
    expect(res.status).toBe(401)
  })

  it('registers only https or loopback redirect URIs, public clients only', async () => {
    // An address of its own: the other tests used up the registration limit of 'local'.
    const send = (body: unknown) =>
      app.request(url('/oauth/register'), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
        body: JSON.stringify(body),
      })
    expect((await send({ redirect_uris: ['http://evil.test/cb'] })).status).toBe(400)
    expect((await send({ redirect_uris: ['javascript:alert(1)'] })).status).toBe(400)
    expect(
      (
        await send({
          redirect_uris: ['https://ok.test/cb'],
          token_endpoint_auth_method: 'client_secret_basic',
        })
      ).status,
    ).toBe(400)
  })

  it('is not served on the Home Assistant ingress listener', async () => {
    const res = await app.request('/.well-known/oauth-authorization-server', {}, { ingress: true })
    expect(res.status).not.toBe(200)
  })
})

describe('helpers', () => {
  it('matches redirect URIs exactly, except the port of a loopback one', () => {
    const reg = ['http://localhost/callback', 'https://claude.ai/api/mcp/auth_callback']
    expect(matchesRedirect(reg, 'http://localhost:1234/callback')).toBe(true)
    expect(matchesRedirect(reg, 'http://localhost:1234/other')).toBe(false)
    expect(matchesRedirect(reg, 'https://claude.ai/api/mcp/auth_callback')).toBe(true)
    expect(matchesRedirect(reg, 'https://claude.ai/api/mcp/auth_callback/')).toBe(false)
    expect(matchesRedirect(reg, 'https://claude.ai:444/api/mcp/auth_callback')).toBe(false)
  })

  it('fetches client documents only from public addresses and proper URLs', () => {
    for (const a of [
      '127.0.0.1',
      '10.1.2.3',
      '192.168.1.109',
      '172.30.32.2',
      '169.254.169.254',
      '100.64.0.1',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
      '::ffff:10.0.0.1',
    ])
      expect(isPublicAddress(a)).toBe(false)
    for (const a of ['160.79.104.10', '1.1.1.1', '2606:4700::1111', '::ffff:1.1.1.1'])
      expect(isPublicAddress(a)).toBe(true)
    expect(isDocumentClientId(CLAUDE_CODE)).toBe(true)
    expect(isDocumentClientId('http://claude.ai/x')).toBe(false)
    expect(isDocumentClientId('https://claude.ai/')).toBe(false)
    expect(isDocumentClientId('https://claude.ai/a/../b')).toBe(false)
    expect(isDocumentClientId('https://claude.ai/x#y')).toBe(false)
  })
})
