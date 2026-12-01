import { describe, expect, it } from 'vitest'
import { en } from './i18n/en.js'
import {
  canRequestInvitation,
  REQUEST_MESSAGE_MAX,
  REQUEST_NAME_MAX,
  requestBody,
  requestErrorKey,
} from './inviteRequest.js'

describe('requesting an invitation', () => {
  it('is offered only when the server says so', () => {
    const base = { hasUsers: true, registrationOpen: false, registration: 'invite' as const }
    expect(canRequestInvitation(base)).toBe(false)
    expect(canRequestInvitation({ ...base, invitationRequest: true })).toBe(true)
    expect(canRequestInvitation({ ...base, invitationRequest: false })).toBe(false)
  })

  it('sends trimmed fields and leaves out the empty ones', () => {
    expect(requestBody(' cas@example.com ', '', '  ')).toEqual({ email: 'cas@example.com' })
    expect(requestBody('cas@example.com', ' Cas ', ' Hello\nthere \n')).toEqual({
      email: 'cas@example.com',
      name: 'Cas',
      message: 'Hello\nthere',
    })
  })

  it('has the limits of the server', () => {
    expect(REQUEST_NAME_MAX).toBe(100)
    expect(REQUEST_MESSAGE_MAX).toBe(500)
  })

  it('has its own text for each way a request is refused', () => {
    const keys = [
      requestErrorKey({ status: 429, code: 'too_many_attempts' }),
      requestErrorKey({ status: 404, code: 'not_found' }),
      requestErrorKey({ status: 502, code: 'mail_failed' }),
      requestErrorKey({ status: 400, code: 'invalid_body' }),
    ]
    expect(keys).toEqual([
      'auth.request.limited',
      'auth.request.unavailable',
      'auth.request.failed',
      'auth.request.invalid',
    ])
    for (const key of keys) expect(en).toHaveProperty([key as string])
    expect(requestErrorKey({ status: 500, code: 'internal' })).toBeNull()
  })
})
