#!/usr/bin/env node
import { createRequire } from 'node:module'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { DingenClient, HttpTransport } from './client.js'
import { createMcpServer } from './server.js'
import { todayIn } from './time.js'

/** `dingen-mcp`: MCP over stdio for Claude Code and Claude Desktop. */
const url = process.env.DINGEN_URL
const token = process.env.DINGEN_TOKEN
if (!url || !token) {
  console.error('Set DINGEN_URL (for example https://dingen.example.com) and DINGEN_TOKEN.')
  process.exit(2)
}
const timezone = process.env.DINGEN_TIMEZONE ?? Intl.DateTimeFormat().resolvedOptions().timeZone
const client = new DingenClient(new HttpTransport(url, token), {
  today: () => todayIn(timezone),
  timezone,
})
// The version of this package: over stdio the MCP server is this client, not the Dingen server.
const { version } = createRequire(import.meta.url)('../package.json') as { version: string }
// One server per connection, for the protocol the client opens with: 2026-07-28
// or, with the `initialize` handshake, the versions before it.
serveStdio(() => createMcpServer(client, { version }), {
  onerror: (err) => console.error(err.message),
})
