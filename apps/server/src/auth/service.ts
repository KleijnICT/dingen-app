import { randomBytes } from 'node:crypto'
import { ulid } from '@dingen/core'
import { and, count, eq, gt, isNull, lt, ne, or } from 'drizzle-orm'
import { sha256 } from '../agents/service.js'
import type { RegistrationMode } from '../config.js'
import type { Db } from '../db.js'
import { invitations, sessions, users } from '../schema.js'
import { createPersonalSpace } from '../spaces/service.js'
import { checkInvitation, type InvitationProblem } from './invitations.js'
import { hashPassword, hasUsablePassword, NO_PASSWORD, verifyPassword } from './password.js'
import { earliest, PurgeTimer } from './purge.js'

export interface User {
  id: string
  email: string
  createdAt: string
  /** Beheerder van deze installatie (het eerste account). */
  isAdmin: boolean
  /** Created through Home Assistant ingress (linked to an HA user). */
  homeAssistant: boolean
  /** False for a Home Assistant account that has not set a password yet. */
  hasPassword: boolean
  /** The day the user last dismissed Today's "new tasks" banner; null = never. */
  todaySeenOn: string | null
  /** Two-step verification (TOTP) is on for this account. */
  twoStep: boolean
  /** Blocked by an administrator: cannot sign in, sessions and tokens do not work. */
  blocked: boolean
}

/** The Home Assistant user behind an ingress request (Supervisor headers). */
export interface HomeAssistantIdentity {
  /** `X-Remote-User-Id`. */
  id: string
  /** `X-Remote-User-Name` (the HA username), if sent. */
  name?: string | undefined
  /** `X-Remote-User-Display-Name`, if sent. */
  displayName?: string | undefined
}

/** Domain of the placeholder email of Home Assistant accounts; `.invalid` never resolves. */
export const HA_EMAIL_DOMAIN = 'home-assistant.invalid'

type UserRow = typeof users.$inferSelect

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    createdAt: row.createdAt,
    isAdmin: row.isAdmin,
    homeAssistant: row.haUserId !== null,
    hasPassword: hasUsablePassword(row.passwordHash),
    todaySeenOn: row.todaySeenOn ?? null,
    twoStep: row.totpEnabledAt !== null,
    blocked: row.blockedAt !== null && row.blockedAt !== undefined,
  }
}

/** A lowercase email local part from an HA username or display name. */
function slug(value: string | undefined): string {
  return (value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 48)
}

export type AuthSource = 'session' | 'token'

export class AuthError extends Error {
  constructor(
    public readonly code:
      | 'email_taken'
      | 'invalid_credentials'
      | 'registration_closed'
      | 'too_many_attempts'
      | 'invite_required'
      | 'password_required'
      | 'invalid_code'
      | 'totp_already_enabled'
      | 'totp_not_started'
      | 'account_blocked'
      | InvitationProblem,
  ) {
    super(code)
  }
}

export interface AuthOptions {
  /**
   * Wie een account mag maken naast de eerste gebruiker: niemand, iedereen of
   * wie een uitnodiging heeft. A function is asked on every use (the mode is
   * stored in the database and an administrator can change it).
   */
  registration: RegistrationMode | (() => RegistrationMode)
  sessionTtlMs?: number
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const MAX_FAILED_ATTEMPTS = 10
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export class AuthService {
  private readonly failedAttempts = new Map<string, { count: number; firstAt: number }>()
  private readonly purgeTimer = new PurgeTimer(
    () => {
      const first = earliest([...this.failedAttempts.values()].map((entry) => entry.firstAt))
      return first === null ? null : first + ATTEMPT_WINDOW_MS
    },
    (now) => this.purgeFailedAttempts(now),
  )
  private readonly sessionTtlMs: number

  constructor(
    private readonly db: Db,
    private readonly options: AuthOptions,
  ) {
    this.sessionTtlMs = options.sessionTtlMs ?? SESSION_TTL_MS
  }

  hasUsers(): boolean {
    const row = this.db.select({ n: count() }).from(users).get()
    return (row?.n ?? 0) > 0
  }

  registrationMode(): RegistrationMode {
    const mode = this.options.registration
    return typeof mode === 'function' ? mode() : mode
  }

  /** Kan iemand zonder uitnodiging nu een account maken? */
  registrationOpen(): boolean {
    return this.registrationMode() === 'open' || !this.hasUsers()
  }

  /**
   * Maakt een account. Het eerste account kan altijd en wordt beheerder; daarna
   * hangt het af van de stand. Bij `invite` wordt de uitnodiging in dezelfde
   * transactie verbruikt, zodat één link nooit twee accounts oplevert.
   */
  async register(emailInput: string, password: string, invite?: string): Promise<User> {
    const email = normalizeEmail(emailInput)
    // Snel weigeren vóór het (trage) wachtwoord-hashen; de transactie controleert opnieuw.
    this.admit(this.db, email, invite)
    const passwordHash = await hashPassword(password)
    return this.db.transaction((tx) => {
      const { first, invitationId } = this.admit(tx, email, invite)
      const now = new Date().toISOString()
      const user: User = {
        id: ulid(),
        email,
        createdAt: now,
        isAdmin: first,
        homeAssistant: false,
        hasPassword: true,
        todaySeenOn: null,
        twoStep: false,
        blocked: false,
      }
      tx.insert(users)
        .values({ id: user.id, email, createdAt: now, isAdmin: first, passwordHash })
        .run()
      createPersonalSpace(tx, user.id, now)
      if (invitationId) {
        tx.update(invitations)
          .set({ usedBy: user.id, usedAt: now })
          .where(eq(invitations.id, invitationId))
          .run()
      }
      return user
    })
  }

  /** Is deze uitnodiging (nog) bruikbaar? */
  checkInvitation(secret: string) {
    return checkInvitation(this.db, secret)
  }

  /** Mag dit account er komen? Gooit een AuthError als dat niet zo is. */
  private admit(
    db: Pick<Db, 'select'>,
    email: string,
    invite: string | undefined,
  ): { first: boolean; invitationId: string | null } {
    const n = db.select({ n: count() }).from(users).get()?.n ?? 0
    const existing = db.select({ id: users.id }).from(users).where(eq(users.email, email)).get()
    if (existing) throw new AuthError('email_taken')
    if (n === 0) return { first: true, invitationId: null }
    switch (this.registrationMode()) {
      case 'open':
        return { first: false, invitationId: null }
      case 'closed':
        throw new AuthError('registration_closed')
      case 'invite': {
        if (!invite) throw new AuthError('invite_required')
        const check = checkInvitation(db, invite)
        if (!check.ok) throw new AuthError(check.problem)
        return { first: false, invitationId: check.row.id }
      }
    }
  }

  async login(emailInput: string, password: string, clientKey: string): Promise<User> {
    const email = normalizeEmail(emailInput)
    const attemptKey = `${email}|${clientKey}`
    this.assertNotLocked(attemptKey)
    const row = this.db.select().from(users).where(eq(users.email, email)).get()
    const ok = row ? await verifyPassword(password, row.passwordHash) : false
    if (!row || !ok) {
      this.recordFailure(attemptKey)
      throw new AuthError('invalid_credentials')
    }
    this.failedAttempts.delete(attemptKey)
    // Only after the right password, so the answer does not tell who is blocked.
    if (row.blockedAt) throw new AuthError('account_blocked')
    return toUser(row)
  }

  /**
   * The account linked to this Home Assistant user, created on the first
   * visit. Ingress bypasses the registration mode: whoever HA lets in gets an
   * account. The first account on the server becomes admin, as with `register`.
   * The account gets a placeholder email and no usable password; it can set one
   * with `setPassword` to sign in on the normal port.
   */
  homeAssistantUser(identity: HomeAssistantIdentity): User {
    return this.db.transaction((tx) => {
      const existing = tx.select().from(users).where(eq(users.haUserId, identity.id)).get()
      if (existing) return toUser(existing)
      const first = (tx.select({ n: count() }).from(users).get()?.n ?? 0) === 0
      const base = slug(identity.name) || slug(identity.displayName) || 'ha'
      const suffix = slug(identity.id).slice(0, 8) || ulid().slice(-8).toLowerCase()
      const taken = (email: string) =>
        tx.select({ id: users.id }).from(users).where(eq(users.email, email)).get() !== undefined
      let email = `${base}@${HA_EMAIL_DOMAIN}`
      if (taken(email)) email = `${base}-${suffix}@${HA_EMAIL_DOMAIN}`
      if (taken(email)) email = `${base}-${ulid().toLowerCase()}@${HA_EMAIL_DOMAIN}`
      const row: UserRow = {
        id: ulid(),
        email,
        passwordHash: NO_PASSWORD,
        createdAt: new Date().toISOString(),
        isAdmin: first,
        haUserId: identity.id,
        todaySeenOn: null,
        totpSecret: null,
        totpPendingSecret: null,
        totpEnabledAt: null,
        totpLastStep: null,
        blockedAt: null,
      }
      tx.insert(users).values(row).run()
      createPersonalSpace(tx, row.id, row.createdAt)
      return toUser(row)
    })
  }

  /**
   * Remembers that the user saw Today's new tasks on `date`. Only a later day than the stored
   * one is taken: a late retry from a device that was offline never moves the day back.
   * Returns the day the account has now.
   */
  markTodaySeen(userId: string, date: string): string | null {
    return this.db.transaction((tx) => {
      tx.update(users)
        .set({ todaySeenOn: date })
        .where(
          and(eq(users.id, userId), or(isNull(users.todaySeenOn), lt(users.todaySeenOn, date))),
        )
        .run()
      const row = tx
        .select({ todaySeenOn: users.todaySeenOn })
        .from(users)
        .where(eq(users.id, userId))
        .get()
      return row?.todaySeenOn ?? null
    })
  }

  /**
   * Sets a new password. The current one is required, except for an account
   * that has none yet (a Home Assistant account). With `signOutOthers`
   * every session of the account ends except `keepSession` (the token of
   * the session that asks); agents' tokens and OAuth connections stay.
   * Returns how many sessions ended.
   */
  async setPassword(
    userId: string,
    newPassword: string,
    currentPassword: string | undefined,
    options: { signOutOthers?: boolean | undefined; keepSession?: string | undefined } = {},
  ): Promise<number> {
    const row = this.db.select().from(users).where(eq(users.id, userId)).get()
    if (!row) throw new AuthError('invalid_credentials')
    if (hasUsablePassword(row.passwordHash)) {
      if (!currentPassword) throw new AuthError('password_required')
      const attemptKey = `password|${userId}`
      this.assertNotLocked(attemptKey)
      if (!(await verifyPassword(currentPassword, row.passwordHash))) {
        this.recordFailure(attemptKey)
        throw new AuthError('invalid_credentials')
      }
      this.failedAttempts.delete(attemptKey)
    }
    const passwordHash = await hashPassword(newPassword)
    return this.db.transaction((tx) => {
      tx.update(users).set({ passwordHash }).where(eq(users.id, userId)).run()
      if (!options.signOutOthers) return 0
      const keep = options.keepSession ? sha256(options.keepSession) : null
      return tx
        .delete(sessions)
        .where(
          keep
            ? and(eq(sessions.userId, userId), ne(sessions.id, keep))
            : eq(sessions.userId, userId),
        )
        .run().changes
    })
  }

  /**
   * Is this the account's password? Wrong guesses count towards the same
   * lock as changing the password. False for an account without a password.
   */
  async checkPassword(userId: string, password: string): Promise<boolean> {
    const row = this.db.select().from(users).where(eq(users.id, userId)).get()
    if (!row) return false
    const attemptKey = `password|${userId}`
    this.assertNotLocked(attemptKey)
    if (!(await verifyPassword(password, row.passwordHash))) {
      this.recordFailure(attemptKey)
      return false
    }
    this.failedAttempts.delete(attemptKey)
    return true
  }

  /** The account with this id, or null. */
  findById(id: string): User | null {
    const row = this.db.select().from(users).where(eq(users.id, id)).get()
    return row ? toUser(row) : null
  }

  /** The account with this email address, or null. */
  findByEmail(emailInput: string): User | null {
    const row = this.db
      .select()
      .from(users)
      .where(eq(users.email, normalizeEmail(emailInput)))
      .get()
    return row ? toUser(row) : null
  }

  /** Maakt een sessie en geeft het geheime cookie-token terug (alleen de hash wordt bewaard). */
  createSession(userId: string): { token: string; expiresAt: string } {
    const token = randomBytes(32).toString('base64url')
    const now = new Date()
    const expiresAt = new Date(now.getTime() + this.sessionTtlMs).toISOString()
    this.db
      .insert(sessions)
      .values({
        id: sha256(token),
        userId,
        createdAt: now.toISOString(),
        expiresAt,
        lastSeenAt: now.toISOString(),
      })
      .run()
    return { token, expiresAt }
  }

  resolveSession(token: string): User | null {
    const now = new Date().toISOString()
    const row = this.db
      .select({ user: users, sessionId: sessions.id })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, now), isNull(users.blockedAt)),
      )
      .get()
    if (!row) return null
    this.db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId)).run()
    return toUser(row.user)
  }

  deleteSession(token: string): void {
    this.db
      .delete(sessions)
      .where(eq(sessions.id, sha256(token)))
      .run()
  }

  /** The number of keys the sign-in limit holds right now. */
  heldAttemptKeys(): number {
    return this.failedAttempts.size
  }

  /**
   * Drops every count of failed attempts whose 15 minutes are over. A timer
   * does this by itself at most a minute later, so a key (an email address
   * with a client address, or an account) stays in memory for 16 minutes
   * after the first failed attempt at most.
   */
  purgeFailedAttempts(now: number = Date.now()): void {
    for (const [key, entry] of this.failedAttempts) {
      if (now - entry.firstAt > ATTEMPT_WINDOW_MS) this.failedAttempts.delete(key)
    }
  }

  /** Stops the purge timer and forgets every count (for a server that shuts down). */
  close(): void {
    this.purgeTimer.stop()
    this.failedAttempts.clear()
  }

  private assertNotLocked(key: string): void {
    const entry = this.failedAttempts.get(key)
    if (!entry) return
    if (Date.now() - entry.firstAt > ATTEMPT_WINDOW_MS) {
      this.failedAttempts.delete(key)
      return
    }
    if (entry.count >= MAX_FAILED_ATTEMPTS) throw new AuthError('too_many_attempts')
  }

  private recordFailure(key: string): void {
    const entry = this.failedAttempts.get(key)
    if (!entry || Date.now() - entry.firstAt > ATTEMPT_WINDOW_MS) {
      this.failedAttempts.set(key, { count: 1, firstAt: Date.now() })
    } else {
      entry.count += 1
    }
    this.purgeTimer.schedule()
  }
}
