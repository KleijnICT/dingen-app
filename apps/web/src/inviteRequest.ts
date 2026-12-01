import type { AuthStatus } from './api.js'
import type { MessageKey } from './i18n/index.js'

/** The server's limits on a request for an invitation (spec/api.md §5.5), after trimming. */
export const REQUEST_NAME_MAX = 100
export const REQUEST_MESSAGE_MAX = 500

/** Does the sign-in screen offer "Request an invitation"? Only when the server says so. */
export function canRequestInvitation(status: AuthStatus): boolean {
  return status.invitationRequest === true
}

export interface InvitationRequestBody {
  email: string
  name?: string
  message?: string
}

/** The body of `POST /api/auth/invitation-request`: trimmed, empty fields left out. */
export function requestBody(email: string, name: string, message: string): InvitationRequestBody {
  const body: InvitationRequestBody = { email: email.trim() }
  if (name.trim()) body.name = name.trim()
  if (message.trim()) body.message = message.trim()
  return body
}

/** The text for a refused request, or null for an error the general texts cover. */
export function requestErrorKey(error: { status: number; code: string }): MessageKey | null {
  if (error.status === 429) return 'auth.request.limited'
  if (error.status === 404) return 'auth.request.unavailable'
  if (error.code === 'mail_failed') return 'auth.request.failed'
  if (error.code === 'invalid_body') return 'auth.request.invalid'
  return null
}
