import { describe, expect, it } from 'vitest'
import { connectRequestFromLocation } from './connect.js'

describe('the consent screen address', () => {
  it('reads the request on /connect', () => {
    expect(connectRequestFromLocation({ pathname: '/connect', search: '?request=abc_123' })).toBe(
      'abc_123',
    )
  })

  it('ignores other paths and an empty request', () => {
    expect(connectRequestFromLocation({ pathname: '/', search: '?request=abc' })).toBeNull()
    expect(connectRequestFromLocation({ pathname: '/connect', search: '' })).toBeNull()
    expect(connectRequestFromLocation({ pathname: '/connect', search: '?request=' })).toBeNull()
  })
})
