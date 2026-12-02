import type { Change, Member, SpaceCursor } from '@dingen/core'
import { type ActivityFilter, createMcpServer, DingenClient, type SyncTransport } from '@dingen/mcp'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { Hono } from 'hono'
import type { ActivityKind, ActivityService } from '../activity/service.js'
import type { Access } from '../agents/access.js'
import type { AgentService } from '../agents/service.js'
import { accessOf } from '../auth/middleware.js'
import type { AppEnv } from '../env.js'
import { logRefusal } from '../refusal.js'
import { challenge } from './oauth.js'
import type { SyncService } from '../sync.js'

/**
 * MCP over Streamable HTTP, in the server itself: Claude Code connects to
 * /mcp with an agent token and gets the same tools as `dingen-mcp` over stdio.
 * Stateless: every request gets a fresh MCP server and a fresh replica from
 * the sync service, with only what the agent can read; its writes are checked
 * against its grants.
 *
 * The handler serves both eras of the protocol: 2026-07-28 (no handshake,
 * every request says its version) and the versions before it (2025-11-25
 * down to 2024-10-07, which open with `initialize`). There are no sessions,
 * so GET and DELETE get 405.
 */
export function mcpRoutes(timezone: string, activity: ActivityService, version: string) {
  const app = new Hono<AppEnv>()

  // One handler for the server; who asks comes along with each request.
  const handler = createMcpHandler((ctx) => {
    const client = ctx.authInfo?.extra?.[CLIENT]
    if (!(client instanceof DingenClient)) throw new Error('MCP request without a client')
    return createMcpServer(client, { version })
  })

  app.all('/', async (c) => {
    // Only tokens, never the session cookie: a web page must not be able to drive the MCP.
    if (!c.get('user') || c.get('authSource') !== 'token') {
      // With OAuth on, the challenge tells a client where to sign in (RFC 9728).
      const oauth = c.get('oauth')
      if (oauth) c.header('www-authenticate', challenge(oauth))
      return c.json({ error: 'unauthorized' }, 401)
    }
    const transport = new ServiceTransport(c.get('sync'), c.get('agents'), accessOf(c), activity)
    const client = new DingenClient(transport, { today: () => todayIn(timezone), timezone })
    // The handler does not look at the token itself: the middleware before this route did.
    const res = await handler.fetch(c.req.raw, {
      authInfo: { token: '', clientId: accessOf(c).actor, scopes: [], extra: { [CLIENT]: client } },
    })
    // A refusal (an unsupported protocol version, a wrong Accept or Content-Type) is one
    // line in the log. Not the 405 for GET: clients of the older versions try that every time.
    if (res.status >= 400 && res.status !== 405) await logRefusal(c, res)
    return res
  })

  return app
}

/** Where the request's client travels in the handler's auth info. */
const CLIENT = 'dingenClient'

class ServiceTransport implements SyncTransport {
  constructor(
    private readonly sync: SyncService,
    private readonly agents: AgentService,
    private readonly access: Access,
    private readonly activityService: ActivityService,
  ) {}

  async activity(filter: ActivityFilter) {
    return this.activityService.list(
      this.access.userId,
      {
        kinds: filter.kinds as ActivityKind[] | undefined,
        actor: filter.actor as Access['actor'] | undefined,
        since: filter.since,
        until: filter.until,
        before: filter.before,
        limit: filter.limit,
      },
      this.access.grants,
    )
  }

  async snapshot() {
    return this.sync.snapshot(this.access.userId, this.access.grants)
  }

  async pullSpaces(cursor: SpaceCursor) {
    return this.sync.pullSpaces(this.access.userId, cursor, undefined, this.access.grants)
  }

  async push(changes: Change[], cursor?: SpaceCursor) {
    return this.sync.push(this.access.userId, changes, {
      access: this.access,
      members: this.agents.memberGrants(this.access.userId),
      cursor,
    })
  }

  async whoami() {
    return this.access.actor
  }

  async grants() {
    return this.access.grants
  }

  async members(): Promise<Member[]> {
    return this.agents.members(this.access.userId)
  }
}

function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}
