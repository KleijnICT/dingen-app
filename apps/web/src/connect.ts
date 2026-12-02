/** The path of the consent screen; the server's /oauth/authorize sends the browser here. */
export const CONNECT_PATH = '/connect'

/** The pending sign-in request on the consent screen, from `?request=…`, or null. */
export function connectRequestFromLocation(
  loc: Pick<Location, 'pathname' | 'search'>,
): string | null {
  if (loc.pathname !== CONNECT_PATH) return null
  const id = new URLSearchParams(loc.search).get('request')?.trim()
  return id ? id : null
}
