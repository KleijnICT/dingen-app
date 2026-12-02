import type { Context } from 'hono'

/**
 * One log line for a request the server refused: the status, the method, the
 * path, what the refusal says, and the `mcp-protocol-version` and
 * `user-agent` the client sent, so the log shows which client and version it
 * was. Below 500 with console.warn, from 500 with console.error. `message`
 * goes before what the body of the response says.
 */
export async function logRefusal(c: Context, res: Response, message = ''): Promise<void> {
  const said = message || (await messageOf(res.clone()))
  const line = `${res.status} ${c.req.method} ${c.req.path}: ${said}${clientOf(c)}`
  if (res.status >= 500) console.error(line)
  else console.warn(line)
}

/** The headers that tell which client it was, as ` [name="value" …]`; empty without them. */
function clientOf(c: Context): string {
  const parts = [
    ['mcp-protocol-version', 40],
    ['user-agent', 120],
  ] as const
  const shown = parts.flatMap(([name, max]) => {
    const value = c.req.header(name)
    return value === undefined ? [] : [`${name}="${forLog(value, max)}"`]
  })
  return shown.length > 0 ? ` [${shown.join(' ')}]` : ''
}

/**
 * A value a client chose, made safe for one log line: only printable ASCII
 * without the quote and the backslash, everything else (line ends, control
 * characters) becomes a space, and cut off at `max` characters. So a client
 * cannot start a new log line or close the quotes around its value.
 */
function forLog(value: string, max: number): string {
  const clean = value
    .replace(/[^\x20-\x7e]|["\\]/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

/** What a refusal says, for the log: the JSON-RPC error message, else the start of the body. */
async function messageOf(res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  let message = text
  try {
    const body = JSON.parse(text) as { error?: unknown }
    const error = body.error
    if (typeof error === 'string') message = error
    else if (error && typeof (error as { message?: unknown }).message === 'string') {
      message = (error as { message: string }).message
    }
  } catch {
    // Not JSON: the text itself.
  }
  return message.replace(/\s+/g, ' ').trim().slice(0, 200)
}
