# OAuth for the MCP server (draft, not built)

Status: a design for review. Nothing in this document is implemented. It
becomes part of `api.md` once it is decided and built.

Goal: Dingen works as a connector in claude.ai and the Claude apps without
pasting a token, for self-hosted servers too. Agent tokens (`Authorization:
Bearer dgn_…`) keep working as they do today.

## 1. What the specifications ask

Read on 2 December 2026. The MCP specification is at revision 2026-07-28
([versioning](https://modelcontextprotocol.io/specification/versioning));
Claude's connector documentation says Claude follows the 2025-03-26,
2025-06-18 and 2025-11-25 authorization specifications
([building connectors](https://claude.com/docs/connectors/building)). So:
build to 2025-11-25 and add what 2026-07-28 adds.

| Subject | Requirement | Source |
| --- | --- | --- |
| OAuth 2.1 | The authorization server must implement OAuth 2.1. | [MCP authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) |
| PKCE | S256, and `code_challenge_methods_supported` in the metadata, or clients refuse. Claude sends S256 always. | [security considerations](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations), [Claude: authentication](https://claude.com/docs/connectors/building/authentication) |
| Protected resource metadata (RFC 9728) | Required, with `authorization_servers`. Clients try `/.well-known/oauth-protected-resource/mcp`, then the root form; a 401 carries `WWW-Authenticate: Bearer resource_metadata="…"`. `resource` must be identical to the URL the client uses. | [server discovery](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery), [RFC 9728 §3.3](https://datatracker.ietf.org/doc/html/rfc9728) |
| Authorization server metadata (RFC 8414) | Required (or OIDC discovery). `issuer` must equal the URL the well-known path was built from (2026-07-28). | same |
| Resource indicators (RFC 8707) | Clients send `resource` on the authorization and token request; the server must check that a token was issued for it. | MCP authorization |
| Tokens | Only in the `Authorization` header, never in the query. 401 for a missing or expired token, 403 `insufficient_scope` for scope. | MCP authorization |
| `iss` in the authorization response (RFC 9207) | Should, new in 2026-07-28; advertise `authorization_response_iss_parameter_supported`. | MCP authorization |
| Client registration | Client ID metadata documents (CIMD): should. Dynamic client registration (DCR): may, deprecated as of 2026-07-28, kept at least twelve months. Order for a client: pre-registered, CIMD, DCR. | [client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration) |
| CIMD duties | Fetch the `client_id` URL (https, with a path), check that the document's `client_id` equals the URL, check `redirect_uri` against it, cache by HTTP headers, at most about 5 KB, never fetch private or loopback addresses. | client registration, [CIMD draft](https://datatracker.ietf.org/doc/html/draft-ietf-oauth-client-id-metadata-document-00) |
| Redirect URIs | Exact match; https or localhost; show the redirect host on the consent screen, warn for localhost-only. | security considerations |
| Lifetimes | Short-lived access tokens; refresh tokens of public clients must rotate; reuse of a rotated token revokes the grant. | security considerations, [RFC 9700 §2.2.2](https://datatracker.ietf.org/doc/html/rfc9700) |
| Consent | Per client and per user, with the client, the scopes and the redirect URI shown, CSRF protection, no framing. | [security best practices](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices) |

What Claude does, from [authentication](https://claude.com/docs/connectors/building/authentication),
[add a custom connector](https://claude.com/docs/connectors/custom/add-unlisted)
and [troubleshooting](https://claude.com/docs/connectors/building/troubleshooting):

- It supports CIMD and DCR. It uses CIMD only when the metadata has
  `client_id_metadata_document_supported: true` and `none` in
  `token_endpoint_auth_methods_supported`; otherwise DCR.
- Callback of claude.ai, Desktop, mobile and Cowork:
  `https://claude.ai/api/mcp/auth_callback`. Claude Code uses a loopback
  redirect on a changing port (`http://localhost/callback`,
  `http://127.0.0.1/callback`, any port); its client document is
  `https://claude.ai/oauth/claude-code-client-metadata`.
- A 401 starts the sign-in. Claude uses the first `authorization_servers`
  entry, and `resource` must equal the URL the user typed, path included.
- It refreshes on a 401 and up to five minutes before expiry; a dead refresh
  token must give `invalid_grant`; the token endpoint takes
  `application/x-www-form-urlencoded`.
- claude.ai connects from Anthropic's network, so the server must be
  reachable from the internet on port 443 over IPv4, on a name that does not
  resolve to a private address. Claude Code connects from the user's machine
  and reaches a server on the local network.

Not found: which client document the hosted Claude apps use, and which
protocol version claude.ai sends.

## 2. The design

### 2.1 Dingen is its own authorization server

One process is both the MCP server (resource server) and the authorization
server. No external identity provider: a self-hosted Dingen has none, and
the person who consents is the Dingen account that is signed in.

Endpoints, all on the public address:

| Path | What |
| --- | --- |
| `GET /.well-known/oauth-protected-resource/mcp` (and the root form) | Resource metadata: `resource` = `<public>/mcp`, `authorization_servers` = [`<public>`], `scopes_supported` = [`dingen`]. |
| `GET /.well-known/oauth-authorization-server` | Server metadata: `issuer` = `<public>`, the endpoints below, `code_challenge_methods_supported: ["S256"]`, `token_endpoint_auth_methods_supported: ["none"]`, `client_id_metadata_document_supported: true`, `authorization_response_iss_parameter_supported: true`, `grant_types_supported: ["authorization_code", "refresh_token"]`. |
| `GET /oauth/authorize` | Checks the request, then shows the consent screen (the web app, signed in). |
| `POST /api/oauth/consent` | The web app's answer: allow with the chosen grants, or deny. Session only. |
| `POST /oauth/token` | Code for tokens, and refresh. Form-encoded. |
| `POST /oauth/register` | DCR, see 2.3. |
| `POST /oauth/revoke` | RFC 7009, so a client can end its own connection. |

`/mcp` without a valid token answers 401 with
`WWW-Authenticate: Bearer resource_metadata="<public>/.well-known/oauth-protected-resource/mcp"`.
Today it answers 401 without that header; agent tokens are not affected.

### 2.2 The client becomes an agent, one per connection

Agents are already the members that act through the MCP: they have a name,
an icon, grants (`all`, `inbox`, an area, a project; read, edit or manage)
and one token, and every change they make is logged under their name
(plan 19). An OAuth connection is the same thing with a different way of
getting its token. So:

- Allowing a connection creates an agent (kind "connection"), named after
  the client's host, for example "claude.ai", with the grants chosen on the
  consent screen. Its changes show in the Logbook as that agent's.
- One agent per consent. Connecting Claude a second time (another
  workspace, another device) gives a second agent, so each can be revoked
  on its own. A client that authorizes again while its agent still exists
  and names it (same client, same user, a still valid refresh token) keeps
  its agent.
- The grants are the consent. OAuth scopes are not used to express them:
  there is one scope, `dingen`, and what the connection may do is what its
  agent may do. This keeps one access model, and the user can widen or
  narrow a connection later in Settings without a new sign-in.

### 2.3 Client registration

- CIMD first: `client_id` is an https URL; the server fetches it (2 s, 5 KB,
  no redirects, never a private, loopback or link-local address, also after
  DNS resolution), checks `client_id` and the redirect URI, and caches it
  for at most an hour.
- DCR as well, because it is still what many clients use and Claude falls
  back to it: `POST /oauth/register` stores the client name and its redirect
  URIs (https or loopback only) and returns a `client_id`. No client
  secrets: every client is public and uses PKCE. Registrations that never
  led to a consent are removed after a day; at most 50 unused ones exist at
  a time.
- Neither is trusted for what it says about itself. The consent screen
  shows the host of the redirect URI and of the `client_id` URL, not the
  self-declared name, as Claude's own guidance says.

### 2.4 The consent screen

A page of the web app, so it has the session, the language and the look of
Dingen. Not signed in: the sign-in screen first (with two-step verification
when the account has it), then back. It shows:

- "claude.ai wants to connect to your Dingen", with the host the answer
  goes to (`claude.ai`) spelled out, and a warning when that is a loopback
  address ("an app on this computer").
- What it may reach: Everything, or chosen areas and projects and the
  Inbox; the same picker as for an agent today.
- What it may do there: read, edit or manage; default edit.
- Allow and Deny. Nothing is pre-approved and there is no "remember": a
  new connection always shows this screen.

Allow posts to `/api/oauth/consent` (session cookie, the same CSRF rule as
the rest of the API); the server makes the agent and a code and answers
with the redirect to the client, with `code`, `state` and `iss`.

### 2.5 Tokens

- Authorization code: 60 seconds, single use, bound to the client, the
  redirect URI, the PKCE challenge and the resource.
- Access token: opaque, random, 1 hour. Refresh token: opaque, rotates on
  every use; using an old one revokes the whole connection (the agent's
  tokens), as RFC 9700 asks. A connection unused for 90 days expires.
- Stored: only SHA-256 hashes, with the agent, the client id, the resource
  and the expiry. No token and no code is ever stored or logged in the
  clear, as for agent tokens today.
- `/mcp` accepts an agent token as today, or an access token whose
  resource is this server's `/mcp` address. Both resolve to an agent and
  its grants; from there on nothing changes.

### 2.6 Settings → Agents

Connections appear in the list of agents, marked "Connected through
sign-in" with the client host, when it connected and when it was last
used. The same edit screen changes its name, icon and grants. They have no
"New token" button. Revoke is the existing "Revoke" of an agent: it sets
`revokedAt`, after which its access and refresh tokens resolve to nobody
at once (the check is on every request). The client then gets a 401,
tries to refresh, gets `invalid_grant` and asks the user to connect again.
Blocking an account does the same for all its connections.

### 2.7 The public address, reverse proxies, Home Assistant

- OAuth is on only when `DINGEN_PUBLIC_URL` is set, and it must be https
  (or `http://localhost` for trying it out). Without it the metadata
  endpoints answer 404 and `/mcp` behaves as today. Issuer, resource and
  every URL in the metadata come from this one setting, never from the
  `Host` header: a request under another name cannot make the server issue
  metadata for that name.
- A reverse proxy must pass `/.well-known/*`, `/oauth/*` and `/mcp` to
  Dingen unchanged, on the root of the host. Dingen under a path prefix
  (`example.com/dingen/`) cannot serve the root well-known paths; that
  setup is not supported for OAuth and the documentation says so.
- One public address. A server reachable under two names gets OAuth on the
  configured one only.
- Home Assistant ingress: no OAuth there. Ingress is a path-prefixed proxy
  behind Home Assistant's own sign-in, claude.ai cannot reach it, and the
  ingress listener treats every request as the owner. The OAuth and
  well-known routes answer 404 on the ingress listener. A Home Assistant
  user who wants the connector exposes Dingen's normal port through their
  own proxy and sets `public_url`, as for mail links today. Consent then
  happens on that public address with a normal Dingen sign-in.
- claude.ai needs the server on the public internet (port 443, IPv4). A
  server only on the home network works with Claude Code and Claude
  Desktop's local connections, not with claude.ai; the documentation says
  so plainly.

### 2.8 Rate limits

Per client address, with the limiter that guards sign-in today: register
10 per hour, authorize 30 per 10 minutes, token 60 per 10 minutes; CIMD
fetches 20 per hour for the whole server. Over the limit: 429.

## 3. Risks and the answers

| Risk | Answer |
| --- | --- |
| Open redirect through `redirect_uri` | Exact match against the registered or documented URIs; only https or loopback; an invalid client or redirect shows an error page and never redirects. |
| Consent phishing: anyone can register a client that calls itself "Claude" on a self-hosted server | The screen shows the host the answer goes to, large, and not the claimed name; loopback gets a warning; consent is never skipped or remembered; the page refuses framing (`frame-ancestors 'none'`). |
| Stolen authorization code | PKCE S256 required, 60 seconds, single use; a second use revokes the tokens made from it. |
| Stolen refresh token | Rotation with reuse detection revokes the connection; hashes only in the database; revocable in Settings. |
| Stolen access token | One hour; bound to this server's resource; the grants limit what it reaches. |
| Token of another server replayed here (confused deputy) | Tokens are opaque and only this server's own hashes resolve; the resource is checked on issue. |
| Server-side request forgery through CIMD | https only, no redirects, address check after resolution, size and time limits, a server-wide rate limit. |
| CSRF on consent | The consent post needs the session cookie and the API's existing CSRF rule; `state` goes back untouched. |
| A wrong `Host` header steers the metadata | Everything comes from `DINGEN_PUBLIC_URL`. |
| Registration flood | Rate limit, a cap on unused registrations, removal after a day. |
| An agent token holder widens its own access | The OAuth and consent endpoints take a browser session only, like Administration. |

## 4. Size

About two weeks of work for one agent, in three pull requests:

1. Server: tables (clients, codes, tokens; one migration), metadata, the
   authorize, token, register and revoke endpoints, CIMD fetching, the
   `/mcp` challenge, rate limits, tests including the refusals above.
   The largest part, roughly 1500 lines with tests.
2. Web app: the consent screen and the connection rows in Settings →
   Agents, in Dutch and English. Roughly 500 lines.
3. Documentation and specification: `api.md`, the README section
   "Connecting Claude", the reverse proxy and Home Assistant notes.

A test against the real claude.ai needs a server on the public internet;
that is not doe.dingen.app unless the lead says so.

## 5. Questions for the lead

1. One agent per connection, with the grants as the consent (2.2): agreed?
2. Default level on the consent screen: edit (proposed) or read?
3. DCR next to CIMD (2.3), although the specification deprecates DCR:
   agreed, for the clients that do not know CIMD yet?
4. Lifetimes: access 1 hour, connection expires after 90 days unused?
5. No OAuth under a path prefix and none on Home Assistant ingress (2.7):
   acceptable for 1.0?
6. Where is the real test against claude.ai done?
