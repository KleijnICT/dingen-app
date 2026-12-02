import { type Context, Hono } from 'hono'
import { z } from 'zod'
import { requireSession } from '../auth/middleware.js'
import type { AppEnv } from '../env.js'
import type { oauthLimits } from '../oauth/limits.js'
import { allowedRedirect, type OAuthService, SCOPE } from '../oauth/service.js'
import { AgentBody, unknownGrant } from './agents.js'
import { clientKey } from './auth.js'

/**
 * OAuth for the MCP server (spec/mcp-oauth-draft.md): the metadata, the
 * authorization, token, registration and revocation endpoints, and the two
 * API calls of the consent screen. All of it answers 404 on the Home
 * Assistant ingress listener, where every request is the owner.
 */

type Ctx = Context<AppEnv>
type Limits = ReturnType<typeof oauthLimits>

/** The path of the web app's consent screen. */
export const CONSENT_PATH = '/connect'

/** The challenge `/mcp` answers a request without a valid token with. */
export function challenge(oauth: OAuthService): string {
  return `Bearer resource_metadata="${oauth.issuer}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"`
}

const Registration = z.object({
  redirect_uris: z.array(z.string().max(2000)).min(1).max(10),
  client_name: z.string().trim().min(1).max(100).optional(),
  token_endpoint_auth_method: z.string().optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
})

const Answer = z.discriminatedUnion('allow', [
  z.object({ allow: z.literal(false) }),
  z.object({ allow: z.literal(true), grants: AgentBody.shape.grants.min(1) }),
])

/** Form fields of a token or revocation request, as strings. */
async function form(c: Ctx): Promise<Record<string, string | undefined> | null> {
  if (!c.req.header('content-type')?.includes('application/x-www-form-urlencoded')) return null
  const body = await c.req.parseBody().catch(() => null)
  if (!body) return null
  const out: Record<string, string | undefined> = {}
  for (const [k, v] of Object.entries(body)) if (typeof v === 'string') out[k] = v
  return out
}

function noStore(c: Ctx): void {
  c.header('cache-control', 'no-store')
  c.header('pragma', 'no-cache')
}

/** A plain error page for an authorization request that cannot be sent back. */
function errorPage(c: Ctx, problem: string): Response {
  const text: Record<string, string> = {
    unknown_client:
      'This app is not known to this Dingen server, or its description could not be read.',
    invalid_redirect_uri: 'The address this app wants the answer sent to is not one it registered.',
    too_many_requests: 'Too many sign-in attempts from this address. Try again later.',
  }
  c.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'")
  c.header('x-frame-options', 'DENY')
  return c.html(
    `<!doctype html><meta charset="utf-8"><title>Dingen</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1>Cannot connect</h1><p>${text[problem] ?? 'The sign-in request is not valid.'}</p></body>`,
    400,
  )
}

export function oauthRoutes(oauth: OAuthService, limits: Limits) {
  const app = new Hono<AppEnv>()

  // Not on the ingress listener: OAuth needs the public address (decision 5).
  app.use('*', async (c, next) => {
    if (c.env?.ingress) return c.json({ error: 'not_found' }, 404)
    await next()
  })

  const resourceMetadata = (c: Ctx) =>
    c.json({
      resource: oauth.resource,
      authorization_servers: [oauth.issuer],
      scopes_supported: [SCOPE],
      bearer_methods_supported: ['header'],
      resource_name: 'Dingen',
    })
  app.get('/.well-known/oauth-protected-resource/mcp', resourceMetadata)
  app.get('/.well-known/oauth-protected-resource', resourceMetadata)

  app.get('/.well-known/oauth-authorization-server', (c) =>
    c.json({
      issuer: oauth.issuer,
      authorization_endpoint: `${oauth.issuer}/oauth/authorize`,
      token_endpoint: `${oauth.issuer}/oauth/token`,
      registration_endpoint: `${oauth.issuer}/oauth/register`,
      revocation_endpoint: `${oauth.issuer}/oauth/revoke`,
      scopes_supported: [SCOPE],
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    }),
  )

  app.get('/oauth/authorize', async (c) => {
    if (!limits.authorize.allow(clientKey(c))) return errorPage(c, 'too_many_requests')
    const query = c.req.query()
    // A client known by its document is fetched; that has its own server-wide limit.
    if (query.client_id?.startsWith('https://') && !limits.documents.allow('server'))
      return errorPage(c, 'too_many_requests')
    const result = await oauth.authorize(query)
    if (result.ok)
      return c.redirect(`${CONSENT_PATH}?request=${encodeURIComponent(result.request.id)}`, 302)
    if ('redirect' in result) return c.redirect(result.redirect, 302)
    return errorPage(c, result.page)
  })

  app.post('/oauth/token', async (c) => {
    noStore(c)
    if (!limits.token.allow(clientKey(c))) return c.json({ error: 'slow_down' }, 429)
    const body = await form(c)
    if (!body) return c.json({ error: 'invalid_request' }, 400)
    const result =
      body.grant_type === 'authorization_code'
        ? oauth.exchangeCode(body)
        : body.grant_type === 'refresh_token'
          ? oauth.refresh(body)
          : ({ error: 'unsupported_grant_type', status: 400 } as const)
    if ('error' in result) return c.json({ error: result.error }, result.status)
    return c.json(result)
  })

  app.post('/oauth/register', async (c) => {
    noStore(c)
    if (!limits.register.allow(clientKey(c))) return c.json({ error: 'slow_down' }, 429)
    const parsed = Registration.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid_client_metadata' }, 400)
    const input = parsed.data
    if (!input.redirect_uris.every(allowedRedirect))
      return c.json({ error: 'invalid_redirect_uri' }, 400)
    if (input.token_endpoint_auth_method && input.token_endpoint_auth_method !== 'none')
      return c.json(
        { error: 'invalid_client_metadata', error_description: 'Only public clients (none)' },
        400,
      )
    const name = input.client_name ?? new URL(input.redirect_uris[0] as string).host
    const client = oauth.register({ name, redirectUris: input.redirect_uris })
    if (client === 'too_many') return c.json({ error: 'slow_down' }, 429)
    return c.json(
      {
        client_id: client.id,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: client.name,
        redirect_uris: client.redirectUris,
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      },
      201,
    )
  })

  app.post('/oauth/revoke', async (c) => {
    noStore(c)
    if (!limits.token.allow(clientKey(c))) return c.json({ error: 'slow_down' }, 429)
    const body = await form(c)
    if (!body?.token) return c.json({ error: 'invalid_request' }, 400)
    oauth.revokeToken(body.token, body.client_id)
    return c.body(null, 200)
  })

  // --- the consent screen (web app, signed in) ---

  app.get('/api/oauth/requests/:id', requireSession, (c) => {
    const request = oauth.request(c.req.param('id'))
    if (!request) return c.json({ error: 'not_found' }, 404)
    return c.json({
      client: { name: request.client.name, kind: request.client.kind },
      redirectHost: request.redirectHost,
      loopback: request.loopback,
      clientHost: request.clientHost,
      expiresAt: new Date(request.expiresAt).toISOString(),
    })
  })

  app.post('/api/oauth/requests/:id', requireSession, async (c) => {
    // JSON only: a form on another site cannot send it without the browser asking first.
    if (!c.req.header('content-type')?.includes('application/json'))
      return c.json({ error: 'invalid_body' }, 400)
    const parsed = Answer.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid_body', issues: parsed.error.issues }, 400)
    if (parsed.data.allow && unknownGrant(c, parsed.data.grants))
      return c.json({ error: 'invalid_grant' }, 400)
    const result = oauth.answer(c.get('userId'), c.req.param('id'), parsed.data)
    return result ? c.json(result) : c.json({ error: 'not_found' }, 404)
  })

  return app
}
