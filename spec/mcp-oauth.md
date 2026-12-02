# OAuth for the MCP server

Dingen works as a connector in claude.ai and the Claude apps without
pasting a token: the app signs in with OAuth 2.1 and the user chooses, on a
consent screen, what it may reach. Agent tokens (`Authorization: Bearer
dgn_…`, [api.md](api.md) §4.1) keep working as before.

This file describes what the server does. The words "must", "must not" and
"may" are normative.

## 1. What it follows

Read on 2 December 2026. The MCP specification is at revision 2026-07-28;
Claude follows the authorization specifications of 2025-03-26, 2025-06-18
and 2025-11-25. Dingen follows 2025-11-25 and what 2026-07-28 adds.

| Subject                                   | What Dingen does                                                                                                    |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| OAuth 2.1                                 | Authorization code with PKCE (S256 only) and refresh tokens. Public clients only: no client secrets.               |
| Protected resource metadata (RFC 9728)    | At `/.well-known/oauth-protected-resource/mcp` and the root form; a 401 on `/mcp` points to it.                     |
| Authorization server metadata (RFC 8414)  | At `/.well-known/oauth-authorization-server`; `issuer` is the public address.                                       |
| Resource indicators (RFC 8707)            | `resource`, when sent, must be `<public>/mcp`; tokens are issued for it and only accepted there.                    |
| `iss` in the authorization response (RFC 9207) | Always sent, also with errors.                                                                                 |
| Client ID metadata documents (CIMD)       | Supported, preferred.                                                                                               |
| Dynamic client registration (RFC 7591)    | Supported, for clients without CIMD. Deprecated by MCP 2026-07-28; kept at least until twelve months after that.   |
| Token revocation (RFC 7009)               | Supported, so a client can end its own connection.                                                                  |

## 2. When OAuth is on

OAuth is on when `DINGEN_PUBLIC_URL` is set to an `https` address, or to an
`http://localhost` address for trying it out, **without a path**. The
issuer, the resource and every URL in the metadata come from this one
setting, never from the `Host` header.

Otherwise OAuth is off: the endpoints below answer 404 and a 401 on `/mcp`
has no `WWW-Authenticate` header. Dingen under a path prefix
(`example.com/dingen/`) cannot serve the root well-known paths and gets no
OAuth.

On the Home Assistant ingress listener every OAuth endpoint, including the
two consent calls, answers 404: ingress is a path-prefixed proxy behind
Home Assistant's own sign-in that claude.ai cannot reach. A Home Assistant
user who wants the connector exposes Dingen's port through their own
reverse proxy and sets `public_url`.

claude.ai connects from Anthropic's network: the server must be reachable
from the internet on port 443 over IPv4, on a name that does not resolve to
a private address. Claude Code connects from the user's machine and also
works with a server on the local network.

## 3. Endpoints

| Endpoint                                                                | Auth    | What                                                         |
| ----------------------------------------------------------------------- | ------- | ------------------------------------------------------------ |
| `GET /.well-known/oauth-protected-resource/mcp` (also without `/mcp`)  | none    | Resource metadata.                                           |
| `GET /.well-known/oauth-authorization-server`                          | none    | Authorization server metadata.                               |
| `GET /oauth/authorize`                                                  | none    | Checks the request and sends the browser to the consent screen. |
| `POST /oauth/token`                                                     | none    | Code for tokens; refresh.                                    |
| `POST /oauth/register`                                                  | none    | Dynamic client registration.                                 |
| `POST /oauth/revoke`                                                    | none    | Revokes a token and its connection.                          |
| `GET /api/oauth/requests/:id`                                           | session | What the consent screen shows.                               |
| `POST /api/oauth/requests/:id`                                          | session | The user's answer.                                           |

`/oauth/*` answers carry `Cache-Control: no-store`. Error bodies of the
token, registration and revocation endpoints are `{"error": "<code>"}` as
in RFC 6749 §5.2, sometimes with `error_description`.

### 3.1 Metadata

Resource metadata:

```json
{
  "resource": "https://dingen.example.com/mcp",
  "authorization_servers": ["https://dingen.example.com"],
  "scopes_supported": ["dingen"],
  "bearer_methods_supported": ["header"],
  "resource_name": "Dingen"
}
```

Authorization server metadata:

```json
{
  "issuer": "https://dingen.example.com",
  "authorization_endpoint": "https://dingen.example.com/oauth/authorize",
  "token_endpoint": "https://dingen.example.com/oauth/token",
  "registration_endpoint": "https://dingen.example.com/oauth/register",
  "revocation_endpoint": "https://dingen.example.com/oauth/revoke",
  "scopes_supported": ["dingen"],
  "response_types_supported": ["code"],
  "grant_types_supported": ["authorization_code", "refresh_token"],
  "code_challenge_methods_supported": ["S256"],
  "token_endpoint_auth_methods_supported": ["none"],
  "revocation_endpoint_auth_methods_supported": ["none"],
  "client_id_metadata_document_supported": true,
  "authorization_response_iss_parameter_supported": true
}
```

`/mcp` without a valid token answers 401 with

```
WWW-Authenticate: Bearer resource_metadata="https://dingen.example.com/.well-known/oauth-protected-resource/mcp", scope="dingen"
```

There is one scope, `dingen`. What a connection may do is not expressed in
scopes but in the grants of its agent (§4).

### 3.2 Clients

A `client_id` is one of:

- **A metadata document URL** (CIMD): `https`, with a path other than `/`,
  no fragment, no user or password, no `.` or `..` segments, and written in
  its normal form. The server fetches it and requires a JSON object whose
  `client_id` equals the URL; its `redirect_uris` that are allowed (below)
  are the client's. The document is kept for an hour, then fetched again.
  The fetch is https only, follows no redirects, takes at most 2 seconds
  and 5 KB, and never connects to a private, loopback, link-local or other
  non-public address; the address is checked on the connection itself, so
  a second DNS answer cannot steer it. A host given as an IP address is
  refused.
- **A registered client**: `POST /oauth/register` with a JSON body
  `{ "redirect_uris": [...], "client_name"?: "..." }` (1 to 10 URIs;
  `token_endpoint_auth_method`, when given, must be `none`). **201** with
  `client_id`, `client_id_issued_at`, `client_name` (the host of the first
  URI when not given), `redirect_uris`, `token_endpoint_auth_method: "none"`,
  `grant_types` and `response_types`. Errors: 400 `invalid_client_metadata`,
  400 `invalid_redirect_uri`, 429 `slow_down` (rate limit, or 50
  registrations that never led to a consent exist). A registration that
  never led to a consent is removed after a day.

A redirect URI is allowed when it is `https`, or `http` on `localhost`,
`127.0.0.1` or `[::1]`, without a fragment or credentials. A redirect in an
authorization request must equal one of the client's exactly, except that
a loopback redirect may use any port (a native client picks one per
sign-in).

What a client says about itself (its name) is not trusted: the consent
screen leads with the host the answer goes to.

### 3.3 `GET /oauth/authorize`

Query: `response_type=code`, `client_id`, `redirect_uri`,
`code_challenge` (S256, 43 characters), `code_challenge_method=S256`,
`state` (optional, returned unchanged), `resource` (optional; when given it
must be `<public>/mcp`, a trailing `/` allowed) and `scope` (optional; only
`dingen`).

- Unknown client, a document that cannot be read, or a redirect URI that
  does not match: **400, an error page**. The browser is never sent to an
  unchecked address.
- Any other problem: **302 to the redirect URI** with `error`
  (`unsupported_response_type`, `invalid_request`, `invalid_target`,
  `invalid_scope`), `state` and `iss`.
- Too many requests: the error page.
- Otherwise: **302 to `/connect?request=<id>`**, the web app's consent
  screen. The request waits 10 minutes for an answer, in memory (a restart
  forgets it).

The error page and `/connect` refuse to be framed
(`Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY`).

### 3.4 The consent screen

The web app shows `/connect` to a signed-in user; a user who is not signed
in signs in first (with two-step verification when the account has it).

`GET /api/oauth/requests/:id` (session) answers

```json
{
  "client": { "name": "Claude", "kind": "document" },
  "redirectHost": "claude.ai",
  "loopback": false,
  "clientHost": "claude.ai",
  "expiresAt": "2026-12-02T10:10:00.000Z"
}
```

`clientHost` is the host of a metadata document URL, `null` for a
registered client; `loopback` is true when the answer goes to this
computer. 404 `not_found` when the request is unknown, answered or expired.

`POST /api/oauth/requests/:id` (session, `Content-Type: application/json`)
takes `{ "allow": false }` or `{ "allow": true, "grants": [Grant, ...] }`
(at least one grant; Grant as in [api.md](api.md) §4.1). It answers
`{ "redirect": "<url>" }`, where the browser goes next: the client's
redirect URI with `code`, `state` and `iss`, or with
`error=access_denied`. Errors: 400 `invalid_body`, 400 `invalid_grant` (an
area or project the user cannot reach), 404 `not_found`.

The web app offers Everything at Edit as the starting choice. Consent is
never skipped or remembered.

### 3.5 `POST /oauth/token`

Form-encoded (`application/x-www-form-urlencoded`).

- `grant_type=authorization_code` with `code`, `client_id`,
  `redirect_uri` (the one of the authorization request), `code_verifier`
  and optionally `resource`.
- `grant_type=refresh_token` with `refresh_token`, `client_id` and
  optionally `resource`.

**200**:

```json
{
  "access_token": "dga_…",
  "token_type": "Bearer",
  "expires_in": 3600,
  "refresh_token": "dgr_…",
  "scope": "dingen"
}
```

Errors: 400 `invalid_request` (not a form), 400 `unsupported_grant_type`,
400 `invalid_grant` (unknown, expired or used code or refresh token, wrong
client, redirect URI or verifier, or a revoked connection), 400
`invalid_target` (wrong `resource`), 429 `slow_down`.

### 3.6 `POST /oauth/revoke`

Form-encoded `token` (an access or refresh token) and optionally
`client_id`. The connection the token belongs to ends. Always **200**
with an empty body, also for an unknown token (RFC 7009 §2.2); 400
`invalid_request` without a token.

## 4. A connection is an agent

Allowing a connection makes an agent ([api.md](api.md) §4.1) with the
grants chosen on the consent screen, named after the client's host (for
example `claude.ai`). It acts, is logged and can be assigned tasks like any
agent. Each consent makes a new agent, so two connections of the same app
(another device, another workspace) can be ended one by one.

A connection has no API token: `tokenPrefix` is `null` and `connection` is
`{ "clientId": "<client_id>" }`. `POST /api/agents/:id/token` answers 404
for it. `PATCH /api/agents/:id` changes its name, look and grants as for
any agent, without signing in again. `DELETE /api/agents/:id` ends it: its
codes and tokens are deleted and the app must ask again. `lastUsedAt` is
the last request with one of its access tokens.

An access token works only on `/mcp`; on any other endpoint it resolves to
nobody (401).

## 5. Codes and tokens

| What               | Prefix | Lifetime                         | Rules                                                                                                              |
| ------------------ | ------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Authorization code | `dgc_` | 60 seconds                       | Single use, bound to the client, the redirect URI and the PKCE challenge. A second use ends the connection.       |
| Access token       | `dga_` | 1 hour                           | Only in the `Authorization` header, only on `/mcp`.                                                                |
| Refresh token      | `dgr_` | 90 days from its issue           | Rotates on every use. Using an old one again ends the connection (RFC 9700 §2.2.2).                                |

A connection that is not used for 90 days therefore expires. A code that is
never exchanged ends its connection when it expires. The server stores
only SHA-256 hashes of codes and tokens, never the values.

## 6. Rate limits

In memory, per client address unless said otherwise:

| What                       | Limit              | Over the limit           |
| -------------------------- | ------------------ | ------------------------ |
| `POST /oauth/register`     | 10 per hour        | 429 `slow_down`          |
| `GET /oauth/authorize`     | 30 per 10 minutes  | The error page           |
| `POST /oauth/token`, `/oauth/revoke` | 60 per 10 minutes | 429 `slow_down` |
| Fetching client documents  | 20 per hour, for the whole server | The error page |

## 7. Risks and the answers

| Risk                                                                 | Answer                                                                                                                                       |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Open redirect through `redirect_uri`                                 | Exact match against the client's URIs; https or loopback only; a bad client or redirect gets an error page, never a redirect.              |
| Consent phishing: a client that calls itself "Claude"                | The screen leads with the host the answer goes to, not the claimed name; loopback gets a warning; consent is never skipped; no framing.     |
| Stolen authorization code                                            | PKCE S256 required, 60 seconds, single use; a second use ends the connection.                                                              |
| Stolen refresh token                                                 | Rotation with reuse detection ends the connection; hashes only; revocable in Settings.                                                     |
| Stolen access token                                                  | One hour; only on `/mcp`; the agent's grants limit what it reaches.                                                                        |
| A token of another server replayed here                              | Tokens are opaque; only this server's own hashes resolve; the resource is checked when issuing and when used.                              |
| Server-side request forgery through CIMD                             | https only, no redirects, the address checked on the connection, size and time limits, a server-wide rate limit.                           |
| CSRF on consent                                                      | The answer needs the session and a JSON body, which a form on another site cannot send without the browser asking first; `state` is kept. |
| A wrong `Host` header steers the metadata                            | Everything comes from `DINGEN_PUBLIC_URL`.                                                                                                 |
| Registration flood                                                   | Rate limit, at most 50 unused registrations, removal after a day.                                                                          |
| An agent widens its own access                                       | The consent calls and agent management take a browser session only.                                                                       |

## 8. Open question for Martien: sessions

Not built; a proposal to decide on. It concerns the browser and app
sessions (protocol.md §10, open points 2 and 3; RC.md 1.37, 2.10, 3.9,
3.13 and 3.14), which OAuth now sits next to.

**Today.** A session lives 30 days from signing in, whatever you do: an app
used every day asks for the password (and the second step) once a month.
`lastSeenAt` is kept but not shown. There is no list of sessions and no way
to end the others; only a reset link and blocking an account end them all.
An OAuth connection, in contrast, lives as long as it is used (90 days
unused) and is listed and ended in Settings → Agents.

**Proposal.**

1. **A session lives 30 days from its last use, not from signing in.** The
   server moves `expiresAt` to 30 days ahead at most once a day, when the
   session is used, and sends the cookie again with the new expiry; the
   Android and Linux apps already read `Set-Cookie`. No absolute maximum:
   a reset link, blocking and (2) end a session when that is needed. This
   is the same rule as OAuth (lives while used) with the shorter window that
   fits a full-access session. Small: one change in `resolveSession` and the
   middleware, a test, protocol.md §10. Best before 1.0, because it changes
   what every client sees.
2. **"Signed in on" in Settings → Account**: the sessions of the account,
   each with a name (from the `User-Agent` at signing in, for example
   "Firefox on Linux", or a name a native app sends), when it signed in and
   when it was last used, this device marked; per session **Sign out**, and
   **Sign out everywhere else**. API: `GET /api/auth/sessions`,
   `DELETE /api/auth/sessions/:id`, `POST /api/auth/sessions/others` (session
   only). One migration (a `name` column). Medium: about a day with the web
   app; the native apps follow. Could also come after 1.0, since it only
   adds.
3. **Fit with OAuth.** Apps that sign in with OAuth stay under Agents (they
   have grants; a session has everything), and the device list says so in
   one line with a link. A reset link ("someone may have my password") also
   ends the connections made by signing in, since they were allowed from a
   session; agent tokens (`dgn_`) stay, as today. Changing the password
   offers "Sign out everywhere else" (RC.md 2.10).

**Questions.** (a) Sessions 30 days from last use, as in 1? Or 90 days, as
OAuth? (b) The device list before 1.0, or after? (c) Should a reset link
also end OAuth connections, as in 3?
