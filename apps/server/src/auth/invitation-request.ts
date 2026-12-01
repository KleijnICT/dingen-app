import { eq } from 'drizzle-orm'
import type { Db } from '../db.js'
import { invitationRequestMail, type MailLocale, mailLocale } from '../mail/messages.js'
import type { MailService } from '../mail/service.js'
import { meta, users } from '../schema.js'

/**
 * Asking for an invitation from the sign-in screen. The administrator chooses
 * an address in Administration; a visitor's request is mailed there and
 * nothing about it is stored. Both settings live in `meta`, like the
 * registration mode. Without an address the feature is off.
 */
export const REQUEST_ADDRESS_KEY = 'registration.requestAddress'
/** The language of the mails: the administrator's when they saved the address. */
export const REQUEST_LANGUAGE_KEY = 'registration.requestLanguage'

/** Per hour: requests from one client, mails about one address, and mails in all. */
export const REQUEST_PER_CLIENT = 5
export const REQUEST_PER_ADDRESS = 2
export const REQUEST_GLOBAL = 20
const WINDOW_MS = 60 * 60 * 1000

export const REQUEST_NAME_MAX = 100
export const REQUEST_MESSAGE_MAX = 500

function read(db: Pick<Db, 'select'>, key: string): string | null {
  const row = db.select({ value: meta.value }).from(meta).where(eq(meta.key, key)).get()
  return row?.value ? row.value : null
}

function write(db: Pick<Db, 'insert' | 'delete'>, key: string, value: string | null): void {
  if (value === null) {
    db.delete(meta).where(eq(meta.key, key)).run()
    return
  }
  db.insert(meta)
    .values({ key, value })
    .onConflictDoUpdate({ target: meta.key, set: { value } })
    .run()
}

/** The address requests are mailed to, or null when none is set. */
export function readRequestAddress(db: Pick<Db, 'select'>): string | null {
  return read(db, REQUEST_ADDRESS_KEY)
}

export function writeRequestAddress(
  db: Pick<Db, 'insert' | 'delete'>,
  address: string | null,
  locale: MailLocale,
): void {
  write(db, REQUEST_ADDRESS_KEY, address)
  write(db, REQUEST_LANGUAGE_KEY, address === null ? null : locale)
}

/** One line of text: no line breaks or other control characters, single spaces. */
export function oneLine(value: string): string {
  return value
    .replace(/\p{Cc}|\u2028|\u2029/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Plain text with line breaks: no other control characters, at most one blank line in a row. */
export function plainText(value: string): string {
  return value
    .replace(/\r\n?|\u2028|\u2029/g, '\n')
    .replace(/[^\P{Cc}\n\t]/gu, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export interface InvitationRequest {
  email: string
  name?: string | undefined
  message?: string | undefined
}

export type RequestResult = 'ok' | 'limited' | 'unavailable' | 'mail_failed'

export class InvitationRequestService {
  private readonly perClient = new Map<string, number[]>()
  private readonly perAddress = new Map<string, number[]>()
  private readonly all = new Map<string, number[]>()

  constructor(
    private readonly db: Db,
    private readonly mail: MailService,
    private readonly options: {
      /** The registration mode in force. */
      mode: () => string
      hasUsers: () => boolean
      demo?: boolean
      /** DINGEN_PUBLIC_URL, for the link to the settings; left out of the mail without it. */
      publicUrl?: string | null
    },
  ) {}

  /** Can a visitor ask for an invitation right now? */
  available(): boolean {
    return (
      !this.options.demo &&
      this.mail.isConfigured() &&
      this.options.mode() === 'invite' &&
      this.options.hasUsers() &&
      readRequestAddress(this.db) !== null
    )
  }

  /**
   * Mails the request to the administrator's address. `ok` also when this
   * address asked too often (nothing is sent then), so the answer says
   * nothing about the address; `limited` for too many requests from one
   * client or on the whole server.
   */
  async request(
    input: InvitationRequest,
    options: { clientKey: string; now?: Date },
  ): Promise<RequestResult> {
    const to = readRequestAddress(this.db)
    if (!to || !this.available()) return 'unavailable'
    const now = options.now ?? new Date()
    const email = input.email.trim()
    const key = email.toLowerCase()
    if (!this.allow(this.perClient, options.clientKey, REQUEST_PER_CLIENT, now)) return 'limited'
    if (!this.allow(this.perAddress, key, REQUEST_PER_ADDRESS, now)) return 'ok'
    if (!this.allow(this.all, 'all', REQUEST_GLOBAL, now)) {
      this.giveBack(this.perAddress, key, now)
      return 'limited'
    }
    const known = this.db.select({ id: users.id }).from(users).where(eq(users.email, key)).get()
    const base = this.options.publicUrl?.replace(/\/+$/, '')
    const message = invitationRequestMail(mailLocale(read(this.db, REQUEST_LANGUAGE_KEY)), {
      email,
      name: oneLine(input.name ?? ''),
      message: plainText(input.message ?? ''),
      hasAccount: known !== undefined,
      settingsLink: base ? `${base}/account?tab=admin` : null,
    })
    try {
      await this.mail.send({ to, replyTo: email, ...message })
      return 'ok'
    } catch {
      // Logged by the mail service. The visitor may try again: this one does not count.
      this.giveBack(this.perAddress, key, now)
      this.giveBack(this.all, 'all', now)
      return 'mail_failed'
    }
  }

  /** Counts a request under `key`; false when it is over `limit` in the past hour. */
  private allow(store: Map<string, number[]>, key: string, limit: number, now: Date): boolean {
    const t = now.getTime()
    if (store.size > 10_000) {
      for (const [k, times] of store) {
        if (!times.some((at) => t - at < WINDOW_MS)) store.delete(k)
      }
    }
    const recent = (store.get(key) ?? []).filter((at) => t - at < WINDOW_MS)
    if (recent.length >= limit) {
      store.set(key, recent)
      return false
    }
    recent.push(t)
    store.set(key, recent)
    return true
  }

  private giveBack(store: Map<string, number[]>, key: string, now: Date): void {
    const times = store.get(key)
    const at = times?.lastIndexOf(now.getTime()) ?? -1
    if (times && at >= 0) times.splice(at, 1)
  }
}
