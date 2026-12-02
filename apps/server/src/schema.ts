import { sql } from 'drizzle-orm'
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

/** Metadata over de installatie zelf. Eén rij per sleutel. */
export const meta = sqliteTable('meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

/** Het sync-log: elke ontvangen wijziging, in volgorde van ontvangst. */
export const changes = sqliteTable(
  'changes',
  {
    seq: integer('seq').primaryKey({ autoIncrement: true }),
    /** The user who pushed the change (the author); access goes through `spaceId`. */
    userId: text('user_id').notNull(),
    /**
     * The space the entity was in when the change was made (plan 23). In the
     * database the column has `default ''` (migration 0008 adds it to existing
     * rows); the server always sets it.
     */
    spaceId: text('space_id').notNull(),
    id: text('id').notNull(),
    clientId: text('client_id').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    fields: text('fields', { mode: 'json' }).notNull().$type<Record<string, unknown>>(),
    ts: text('ts').notNull(),
    receivedAt: text('received_at').notNull(),
    /** Who made the change: `user:<id>` or `agent:<id>` (plan 19). Old rows: the owner. */
    actor: text('actor'),
  },
  (t) => [
    uniqueIndex('changes_user_change_idx').on(t.userId, t.id),
    index('changes_user_seq_idx').on(t.userId, t.seq),
    index('changes_space_seq_idx').on(t.spaceId, t.seq),
  ],
)

/** De gematerialiseerde staat per entiteit, zodat de API niet het log hoeft af te spelen. */
export const entities = sqliteTable(
  'entities',
  {
    /** The maker of the entity; access goes through `spaceId`. */
    userId: text('user_id').notNull(),
    /** The space the entity lives in (plan 23); `default ''` in the database, see `changes`. */
    spaceId: text('space_id').notNull(),
    entityType: text('entity_type').notNull(),
    id: text('id').notNull(),
    data: text('data', { mode: 'json' }).notNull().$type<Record<string, unknown>>(),
    fieldTs: text('field_ts', { mode: 'json' }).notNull().$type<Record<string, string>>(),
    deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false),
    updatedSeq: integer('updated_seq').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.entityType, t.id] }),
    // Per space and type, and point lookups by id within the user's spaces.
    index('entities_space_type_id_idx').on(t.spaceId, t.entityType, t.id),
  ],
)

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: text('created_at').notNull(),
  /** Beheerder van deze installatie: mag uitnodigingen maken. Het eerste account. */
  isAdmin: integer('is_admin', { mode: 'boolean' }).notNull().default(false),
  /**
   * Home Assistant user id (the add-on's ingress, `X-Remote-User-Id`). Such an
   * account starts without a usable password; see `NO_PASSWORD` in auth/password.ts.
   */
  haUserId: text('ha_user_id').unique(),
  /** The day the user last saw Today's new tasks (OK on the banner); YYYY-MM-DD or null. */
  todaySeenOn: text('today_seen_on'),
  /**
   * Two-step verification (TOTP): the base32 secret once it is on. Never sent
   * to a client after setup.
   */
  totpSecret: text('totp_secret'),
  /** A secret being set up, until the first code confirms it. */
  totpPendingSecret: text('totp_pending_secret'),
  /** When two-step verification was turned on; null when it is off. */
  totpEnabledAt: text('totp_enabled_at'),
  /** The time step of the last accepted code, so a code cannot be used twice. */
  totpLastStep: integer('totp_last_step'),
  /**
   * When an administrator blocked the account (ISO), or null. A blocked
   * account cannot sign in and its sessions, API tokens and agent tokens do
   * not work; its data stays until the account is deleted.
   */
  blockedAt: text('blocked_at'),
})

export type SpaceKind = 'personal' | 'shared'
export type SpaceLevel = 'read' | 'edit' | 'manage'

/**
 * Spaces (plan 23): every entity lives in one. Each user has one personal
 * space; shared spaces come with sharing. Agents are not members: their reach
 * follows from their user's memberships plus their own grants (plan 19).
 */
export const spaces = sqliteTable(
  'spaces',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull().$type<SpaceKind>(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('spaces_owner_idx').on(t.ownerId),
    // One personal space per user.
    uniqueIndex('spaces_personal_owner_idx').on(t.ownerId).where(sql`kind = 'personal'`),
  ],
)

/** Who is in a space, with which level. The owner is a member with `manage`. */
export const spaceMembers = sqliteTable(
  'space_members',
  {
    spaceId: text('space_id')
      .notNull()
      .references(() => spaces.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    level: text('level').notNull().$type<SpaceLevel>(),
    joinedAt: text('joined_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.spaceId, t.userId] }),
    index('space_members_user_idx').on(t.userId),
  ],
)

/** Browsersessies. `id` is de sha256 van het cookie-token. */
export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
)

/** API-tokens voor clients en Claude. Alleen de hash wordt bewaard. */
export const apiTokens = sqliteTable(
  'api_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    prefix: text('prefix').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    createdAt: text('created_at').notNull(),
    lastUsedAt: text('last_used_at'),
    /** The agent this token belongs to (plan 19); one active token per agent. */
    agentId: text('agent_id').references(() => agents.id, { onDelete: 'cascade' }),
  },
  (t) => [index('api_tokens_user_idx').on(t.userId), index('api_tokens_agent_idx').on(t.agentId)],
)

/** Agents (plan 19): a named member of one user, acting through its own token. */
export const agents = sqliteTable(
  'agents',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    icon: text('icon').notNull(),
    color: text('color').notNull(),
    createdAt: text('created_at').notNull(),
    revokedAt: text('revoked_at'),
    /**
     * For a connection made by signing in (OAuth): the client it was made for.
     * Null for an agent with a token made in Settings.
     */
    oauthClientId: text('oauth_client_id'),
    /** Connections only: when its access token was last used (agents with a token keep it there). */
    lastUsedAt: text('last_used_at'),
  },
  (t) => [index('agents_user_idx').on(t.userId)],
)

/** What an agent may do where: scope `all`, `inbox`, `area` or `project` with a level. */
export const agentGrants = sqliteTable(
  'agent_grants',
  {
    agentId: text('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    scope: text('scope').notNull().$type<'all' | 'inbox' | 'area' | 'project'>(),
    /** Area or project id; '' for `all` and `inbox`. */
    scopeId: text('scope_id').notNull().default(''),
    level: text('level').notNull().$type<'read' | 'edit' | 'manage'>(),
  },
  (t) => [primaryKey({ columns: [t.agentId, t.scope, t.scopeId] })],
)

/**
 * Agenda's die een gebruiker volgt (alleen lezen). De URL is geheim: hij gaat
 * na het toevoegen nooit meer naar een client en komt niet in logs.
 */
export const calendars = sqliteTable(
  'calendars',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color'),
    /** Het gebied waar de agenda bij hoort (voor het gebiedfilter van Vandaag); null is geen. */
    areaId: text('area_id'),
    /** Nu altijd 'ics'; ruimte voor 'caldav'. */
    kind: text('kind').notNull().default('ics'),
    url: text('url').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('calendars_user_idx').on(t.userId)],
)

// --- herinneringen ---

/**
 * Web-push-abonnementen: één per browser (apparaat). Het endpoint is uniek;
 * meldt een ander account zich op hetzelfde apparaat aan, dan neemt dat het over.
 */
export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    /** The app language on the device ('en', 'nl'); null: English. */
    language: text('language'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('push_subscriptions_user_idx').on(t.userId)],
)

/**
 * Verstuurde herinneringen. `moment` is het tijdstip (ISO) waarop hij afging;
 * een verzette herinnering heeft een nieuw moment en gaat dus opnieuw uit.
 */
export const reminderDeliveries = sqliteTable(
  'reminder_deliveries',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    taskId: text('task_id').notNull(),
    moment: text('moment').notNull(),
    sentAt: text('sent_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.taskId, t.moment] })],
)

/**
 * Uitnodigingen om een account te maken (DINGEN_REGISTRATION=invite). Eenmalig
 * bruikbaar; alleen de sha256 van het geheim wordt bewaard.
 */
export const invitations = sqliteTable(
  'invitations',
  {
    id: text('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    usedBy: text('used_by').references(() => users.id, { onDelete: 'set null' }),
    usedAt: text('used_at'),
    revokedAt: text('revoked_at'),
  },
  (t) => [index('invitations_created_by_idx').on(t.createdBy)],
)

/**
 * One-time links to choose a new password: by mail (`createdBy` null, one
 * hour) or made by an administrator (24 hours). Only the sha256 of the secret
 * is stored.
 */
export const passwordResets = sqliteTable(
  'password_resets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
  },
  (t) => [index('password_resets_user_idx').on(t.userId)],
)

/** Recovery codes for two-step verification: ten per user, each usable once; hashes only. */
export const totpRecoveryCodes = sqliteTable(
  'totp_recovery_codes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    createdAt: text('created_at').notNull(),
    usedAt: text('used_at'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.codeHash] })],
)

/**
 * OAuth clients (MCP connectors): registered (DCR) or known by their client
 * ID metadata document (CIMD), whose `id` is then that document's URL.
 */
export const oauthClients = sqliteTable('oauth_clients', {
  id: text('id').primaryKey(),
  kind: text('kind').notNull().$type<'registered' | 'document'>(),
  name: text('name').notNull(),
  /** JSON array of the exact redirect URIs. */
  redirectUris: text('redirect_uris').notNull(),
  createdAt: text('created_at').notNull(),
  /** When a user first allowed it; a registration that never gets this is removed after a day. */
  consentedAt: text('consented_at'),
})

/**
 * Authorization codes and tokens of OAuth connections; only SHA-256 hashes.
 * A connection is an agent (`agents.oauth_client_id`); revoking the agent
 * deletes its rows.
 */
export const oauthTokens = sqliteTable(
  'oauth_tokens',
  {
    hash: text('hash').primaryKey(),
    kind: text('kind').notNull().$type<'code' | 'access' | 'refresh'>(),
    agentId: text('agent_id')
      .notNull()
      .references(() => agents.id, { onDelete: 'cascade' }),
    clientId: text('client_id').notNull(),
    /** The MCP address the token is for (RFC 8707). */
    resource: text('resource').notNull(),
    /** Codes only: the redirect URI and the PKCE S256 challenge. */
    redirectUri: text('redirect_uri'),
    codeChallenge: text('code_challenge'),
    createdAt: text('created_at').notNull(),
    expiresAt: text('expires_at').notNull(),
    /** Codes and refresh tokens are single use: set when used; a second use revokes the connection. */
    usedAt: text('used_at'),
  },
  (t) => [index('oauth_tokens_agent_idx').on(t.agentId)],
)
