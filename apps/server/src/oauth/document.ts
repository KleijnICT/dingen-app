import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'

/**
 * Client ID metadata documents (CIMD,
 * draft-ietf-oauth-client-id-metadata-document): a client's `client_id` is an
 * https URL whose JSON describes it. Fetching a URL a stranger chose is a
 * server-side request forgery risk, so: https only, no redirects, at most
 * 5 KB in 2 seconds, and never to a private, loopback, link-local or other
 * non-public address, checked on the address the connection really uses.
 */

export interface ClientDocument {
  client_id?: string
  client_name?: string
  redirect_uris?: string[]
  token_endpoint_auth_method?: string
}

export type FetchDocument = (url: string) => Promise<ClientDocument>

export const MAX_DOCUMENT_BYTES = 5 * 1024
export const DOCUMENT_TIMEOUT_MS = 2000

/** Is this `client_id` a document URL as the draft allows: https, a path, no fragment or credentials. */
export function isDocumentClientId(id: string): boolean {
  let url: URL
  try {
    url = new URL(id)
  } catch {
    return false
  }
  return (
    url.protocol === 'https:' &&
    url.pathname !== '/' &&
    !url.hash &&
    !url.username &&
    !url.password &&
    // The URL parser removes dot segments, so look at the text as given.
    !/\/\.{1,2}(\/|$|\?)/.test(id) &&
    url.toString() === id
  )
}

// Two lists: Node's BlockList lets an IPv6 rule such as ::ffff:0:0/96 match every
// IPv4 address, so IPv4 and IPv6 rules must not share one list.
const blocked4 = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blocked4.addSubnet(net, prefix, 'ipv4')
const blocked6 = new BlockList()
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  blocked6.addSubnet(net, prefix, 'ipv6')

/** An address the server may connect to for a client document. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked4.check(address, 'ipv4')
  if (family !== 6) return false
  // An IPv4 address written as IPv6 (::ffff:a.b.c.d or ::ffff:xxxx:xxxx) counts as that IPv4 address.
  const mapped = /^::ffff:(.+)$/i.exec(address)?.[1]
  if (mapped !== undefined) {
    if (isIP(mapped) === 4) return isPublicAddress(mapped)
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(mapped)
    if (!hex) return false
    const n = (Number.parseInt(hex[1] as string, 16) << 16) | Number.parseInt(hex[2] as string, 16)
    return isPublicAddress([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'))
  }
  return !blocked6.check(address, 'ipv6')
}

/** Fetches a client document over https, with the address check in the DNS lookup itself. */
export const fetchDocument: FetchDocument = (url) =>
  new Promise((resolve, reject) => {
    if (!isDocumentClientId(url)) {
      reject(new Error('not a document URL'))
      return
    }
    const target = new URL(url)
    if (isIP(target.hostname.replace(/^\[|\]$/g, ''))) {
      reject(new Error('an address, not a name'))
      return
    }
    const req = request(
      target,
      {
        method: 'GET',
        headers: { accept: 'application/json' },
        timeout: DOCUMENT_TIMEOUT_MS,
        // The connection goes to the address checked here, so a second DNS answer cannot steer it.
        lookup: (hostname, options, callback) => {
          dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
            if (err) return callback(err, '', 0)
            const list = addresses as LookupAddress[]
            const bad = list.find((a) => !isPublicAddress(a.address))
            const first = list[0]
            if (bad || !first) return callback(new Error('not a public address'), '', 0)
            if ((options as { all?: boolean }).all)
              return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list)
            callback(null, first.address, first.family)
          })
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume()
          reject(new Error(`status ${res.statusCode}`))
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > MAX_DOCUMENT_BYTES) {
            req.destroy(new Error('too large'))
            return
          }
          chunks.push(chunk)
        })
        res.on('end', () => {
          try {
            const doc = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
            if (!doc || typeof doc !== 'object' || Array.isArray(doc))
              throw new Error('not an object')
            resolve(doc as ClientDocument)
          } catch (err) {
            reject(err)
          }
        })
      },
    )
    // The whole fetch, not only idle time, is bounded.
    const timer = setTimeout(() => req.destroy(new Error('timeout')), DOCUMENT_TIMEOUT_MS)
    req.on('close', () => clearTimeout(timer))
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    req.end()
  })
