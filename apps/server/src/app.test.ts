import { SYNC_PROTOCOL } from '@dingen/core'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { createApp, handleError } from './app.js'
import { openDatabase } from './db.js'

const database = openDatabase(':memory:')
const app = createApp({ db: database.db, version: 'test', sqliteVersion: database.sqliteVersion })

afterAll(() => database.close())

describe('server', () => {
  it('meldt gezondheid met databasestatus', async () => {
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toMatchObject({
      status: 'ok',
      app: 'Dingen',
      version: 'test',
      build: null,
      database: 'ok',
      syncProtocol: SYNC_PROTOCOL,
    })
    expect(body.sqliteVersion).toMatch(/^3\./)
  })

  it('geeft JSON 404 voor onbekende API-paden', async () => {
    const res = await app.request('/api/bestaat-niet')
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ error: 'not_found' })
  })
})

describe('mcp', () => {
  it('weigert zonder token, ook met een sessie', async () => {
    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'mcp@test.nl', password: 'wachtwoord123' }),
    })
    const cookie = reg.headers.get('set-cookie') ?? ''
    const withCookie = await app.request('/mcp', { method: 'POST', headers: { cookie } })
    expect(withCookie.status).toBe(401)
    const tokenRes = await app.request('/api/agents', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'claude',
        icon: 'bot',
        color: 'gray',
        grants: [{ scope: 'all', level: 'manage' }],
      }),
    })
    const { token } = (await tokenRes.json()) as { token: string }

    const call = (body: unknown) =>
      app.request('/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      })
    const listed = await call({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} })
    expect(listed.status).toBe(200)
    const text = await listed.text()
    expect(text).toContain('create_task')

    const created = await call({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'create_task', arguments: { title: 'Via MCP' } },
    })
    expect(created.status).toBe(200)
    expect(await created.text()).toMatch(/when.{1,4}:.{1,4}inbox/)

    const snapshot = await app.request('/api/sync/snapshot', {
      headers: { authorization: `Bearer ${token}` },
    })
    const body = (await snapshot.json()) as { entities: { data: { title?: string } }[] }
    expect(body.entities.map((e) => e.data.title)).toEqual(['Via MCP'])
  })
})

describe('errors', () => {
  async function agentToken(email: string): Promise<string> {
    const reg = await app.request('/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password: 'wachtwoord123' }),
    })
    // Only the first account may register here; later ones sign in to it.
    const cookie =
      reg.headers.get('set-cookie') ??
      (
        await app.request('/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email, password: 'wachtwoord123' }),
        })
      ).headers.get('set-cookie') ??
      ''
    const res = await app.request('/api/agents', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        name: 'versie',
        icon: 'bot',
        color: 'gray',
        grants: [{ scope: 'all', level: 'manage' }],
      }),
    })
    return ((await res.json()) as { token: string }).token
  }

  it('answers an unsupported MCP protocol version with a 400, logged as one line', async () => {
    const token = await agentToken('mcp@test.nl')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const res = await app.request('/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${token}`,
          'mcp-protocol-version': '2099-01-01',
          'user-agent': 'voorbeeld-client/1.2.3',
        },
        // A client of a newer revision than the server knows, with the per-request envelope of 2026-07-28.
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/list',
          params: {
            _meta: {
              'io.modelcontextprotocol/protocolVersion': '2099-01-01',
              'io.modelcontextprotocol/clientCapabilities': {},
            },
          },
        }),
      })
      expect(res.status).toBe(400)
      const body = (await res.json()) as { jsonrpc: string; error: { message: string } }
      expect(body.jsonrpc).toBe('2.0')
      expect(body.error.message).toContain('Unsupported protocol version')
      expect(error).not.toHaveBeenCalled()
      expect(warn).toHaveBeenCalledTimes(1)
      const [line] = warn.mock.calls[0] as [unknown]
      expect(line).toMatch(/^400 POST \/mcp: Unsupported protocol version: 2099-01-01/)
      expect(line).toMatch(
        / \[mcp-protocol-version="2099-01-01" user-agent="voorbeeld-client\/1\.2\.3"\]$/,
      )
      expect(String(line)).not.toContain('\n')
    } finally {
      warn.mockRestore()
      error.mockRestore()
    }
  })

  const post = (token: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request('/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${token}`,
        ...headers,
      },
      body: JSON.stringify(body),
    })

  /** The JSON-RPC message of an answer, whether it came as JSON or as an event stream. */
  async function rpc(
    res: Response,
  ): Promise<{ result?: Record<string, unknown>; error?: unknown }> {
    const text = await res.text()
    const data = text
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter((line) => line !== '')
    return JSON.parse(data.length > 0 ? (data.at(-1) as string) : text)
  }

  // The versions that open with `initialize`: the server answers with the one the client asked for.
  it.each(['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05', '2024-10-07'])(
    'serves MCP protocol %s',
    async (version) => {
      const token = await agentToken('mcp@test.nl')
      const init = await post(token, {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: version,
          capabilities: {},
          clientInfo: { name: 'test', version: '0' },
        },
      })
      expect(init.status).toBe(200)
      expect((await rpc(init)).result).toMatchObject({
        protocolVersion: version,
        serverInfo: { name: 'dingen' },
      })

      const listed = await post(
        token,
        { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
        { 'mcp-protocol-version': version },
      )
      expect(listed.status).toBe(200)
      const tools = (await rpc(listed)).result?.tools as { name: string }[]
      expect(tools.map((t) => t.name)).toContain('create_task')
    },
  )

  it('serves MCP protocol 2026-07-28, which has no handshake', async () => {
    const token = await agentToken('mcp@test.nl')
    const client = new Client(
      { name: 'test', version: '0' },
      { versionNegotiation: { mode: { pin: '2026-07-28' } } },
    )
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
        fetch: (url, init) => app.request(String(url), init),
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    )
    try {
      expect(client.getNegotiatedProtocolVersion()).toBe('2026-07-28')
      expect(client.getServerVersion()).toMatchObject({ name: 'dingen' })
      const { tools } = await client.listTools()
      expect(tools.map((t) => t.name)).toContain('create_task')
      const made = await client.callTool({
        name: 'create_task',
        arguments: { title: 'Via 2026-07-28' },
      })
      expect(made.isError).toBeFalsy()
      expect(JSON.stringify(made.content)).toContain('Via 2026-07-28')
    } finally {
      await client.close()
    }
  })

  it('has no sessions: GET and DELETE on /mcp get 405, without a log line', async () => {
    const token = await agentToken('mcp@test.nl')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      for (const method of ['GET', 'DELETE']) {
        const res = await app.request('/mcp', {
          method,
          headers: { accept: 'text/event-stream', authorization: `Bearer ${token}` },
        })
        expect(res.status).toBe(405)
      }
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('keeps the 500 and the stack for an unexpected error, and passes an HTTPException through', async () => {
    const probe = new Hono()
    probe.get('/boom', () => {
      throw new Error('kapot')
    })
    probe.get('/teapot', () => {
      throw new HTTPException(418, { message: 'thee' })
    })
    probe.onError(handleError)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const boom = await probe.request('/boom')
      expect(boom.status).toBe(500)
      expect(await boom.json()).toEqual({ error: 'internal' })
      expect(error).toHaveBeenCalledTimes(1)
      expect((error.mock.calls[0] as [unknown])[0]).toBeInstanceOf(Error)

      const teapot = await probe.request('/teapot')
      expect(teapot.status).toBe(418)
      expect(await teapot.text()).toBe('thee')
      expect(warn).toHaveBeenCalledWith('418 GET /teapot: thee')
      expect(error).toHaveBeenCalledTimes(1)
    } finally {
      warn.mockRestore()
      error.mockRestore()
    }
  })

  it('logs what the client sent as one line: no line ends, no quotes, cut off', async () => {
    const probe = new Hono()
    probe.get('/nee', () => {
      throw new HTTPException(400, { message: 'nee' })
    })
    probe.onError(handleError)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // A Request refuses a real line end in a header, so the handler gets the headers directly.
      const sent: Record<string, string> = {
        'mcp-protocol-version': `2026-07-28\r\n500 GET /nep: vals" x="\\\u0007\u2028${'a'.repeat(100)}`,
        'user-agent': `kwaad\n${'b'.repeat(300)}`,
      }
      const res = await handleError(new HTTPException(400, { message: 'nee' }), {
        req: { method: 'GET', path: '/nee', header: (name: string) => sent[name] },
      } as never)
      expect(res.status).toBe(400)
      const [line] = warn.mock.calls[0] as [string]
      expect(line).not.toMatch(/[^\x20-\x7e…]/)
      expect(line.match(/"/g)).toHaveLength(4)
      expect(line).not.toContain('\\')
      expect(line).toBe(
        `400 GET /nee: nee [mcp-protocol-version="${'2026-07-28 500 GET /nep: vals x= aaaaaaaaaaaaaaa'.slice(0, 40)}…" user-agent="${`kwaad ${'b'.repeat(300)}`.slice(0, 120)}…"]`,
      )

      // Without those headers the line ends at the message.
      warn.mockClear()
      await probe.request('/nee')
      expect(warn).toHaveBeenCalledWith('400 GET /nee: nee')
    } finally {
      warn.mockRestore()
    }
  })
})
