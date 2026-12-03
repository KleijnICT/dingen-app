import { APP_NAME, type EntityType } from '@dingen/core'
import {
  ArrowDownUp,
  Bot,
  CalendarDays,
  Info,
  Settings as SettingsIcon,
  ShieldCheck,
  Tags,
  UserRound,
  X,
} from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { ApiError, api, errorText, type User } from './api.js'
import { underPrefix, withBase } from './base.js'
import { AdminSettings } from './components/AdminSettings.js'
import { AgentSettings } from './components/AgentSettings.js'
import { CalendarSettings } from './components/CalendarSettings.js'
import { PaneHeader } from './components/Pane.js'
import { ReminderSettings } from './components/ReminderSettings.js'
import { TagSettings } from './components/TagSettings.js'
import { TwoStepSettings } from './components/TwoStepSettings.js'
import { LOCALES, type Locale, setLocale, useLocale, useT } from './i18n/index.js'
import { setCompletionSound, useCompletionSound } from './prefs.js'
import type { SettingsTab } from './settingsTab.js'
import { previewCompletionSound } from './sound.js'

const TABS = [
  { id: 'general', icon: SettingsIcon },
  { id: 'account', icon: UserRound },
  { id: 'agents', icon: Bot },
  { id: 'tags', icon: Tags },
  { id: 'calendars', icon: CalendarDays },
  { id: 'data', icon: ArrowDownUp },
  // --- beheer: alleen voor beheerders (plan 32) ---
  { id: 'admin', icon: ShieldCheck, adminOnly: true },
  { id: 'about', icon: Info },
] as const satisfies readonly { id: SettingsTab; icon: unknown; adminOnly?: boolean }[]
type TabId = SettingsTab

interface Props {
  user: User
  onSignedOut: () => void
  onClose: () => void
  /** The tab to open on (a link like `/account?tab=admin`); else the first. */
  initialTab?: SettingsTab | undefined
}

/** The settings window: a dialog over the app with a tab per subject. */
export function Settings({ user, onSignedOut, onClose, initialTab }: Props) {
  const t = useT()
  const [tab, setTab] = useState<TabId>(initialTab ?? 'general')
  const dialog = useRef<HTMLDivElement>(null)

  useEffect(() => {
    dialog.current?.focus()
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return (
    <div
      className="settings-backdrop"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={dialog}
        className="settings"
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.title')}
        tabIndex={-1}
      >
        <PaneHeader
          as="h1"
          className="settings-head"
          title={t(`settings.tab.${tab}`)}
          actions={
            <button
              type="button"
              className="icon-button"
              aria-label={t('settings.close')}
              title={t('settings.close')}
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          }
        />
        <div className="settings-tabs" role="tablist">
          {TABS.filter((tab) => !('adminOnly' in tab) || user.isAdmin).map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`settings-tab ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{t(`settings.tab.${id}`)}</span>
            </button>
          ))}
        </div>
        <div className="settings-body" role="tabpanel">
          {tab === 'general' && <General />}
          {tab === 'account' && <Account user={user} onSignedOut={onSignedOut} />}
          {tab === 'agents' && <AgentSettings />}
          {tab === 'tags' && <TagSettings />}
          {tab === 'calendars' && <CalendarSettings />}
          {tab === 'data' && <DataTab />}
          {tab === 'admin' && user.isAdmin && <AdminSettings me={user} />}
          {tab === 'about' && <About />}
        </div>
      </div>
    </div>
  )
}

function General() {
  const t = useT()
  const locale = useLocale()
  return (
    <div className="settings-form">
      <label className="settings-field">
        <span>{t('account.language')}</span>
        <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
          {(Object.keys(LOCALES) as Locale[]).map((code) => (
            <option key={code} value={code}>
              {LOCALES[code].name}
            </option>
          ))}
        </select>
      </label>
      <ReminderSettings />
      <SoundSettings />
    </div>
  )
}

/** Settings → General: the sound when you check something off, on this device. */
function SoundSettings() {
  const t = useT()
  const on = useCompletionSound()
  return (
    <div className="settings-field reminder-settings">
      <span>{t('sound.settings.title')}</span>
      <label className="reminder-switch">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => setCompletionSound(e.target.checked)}
        />
        {t('sound.settings.device')}
      </label>
      <p className="muted">{t('sound.settings.help')}</p>
      <div>
        <button type="button" className="button-secondary" onClick={previewCompletionSound}>
          {t('sound.settings.test')}
        </button>
      </div>
    </div>
  )
}

function Account({ user, onSignedOut }: { user: User; onSignedOut: () => void }) {
  const t = useT()
  // Inside Home Assistant (ingress) Home Assistant signs you in; signing out would not stick.
  const ingress = underPrefix()
  async function logout() {
    await api.post('/api/auth/logout')
    onSignedOut()
  }
  return (
    <div className="settings-form">
      <p>{t('account.signedInAs', { email: user.email, app: APP_NAME })}</p>
      {user.homeAssistant && (
        <p className="muted">{t('account.homeAssistant', { email: user.email })}</p>
      )}
      <PasswordForm hasPassword={user.hasPassword !== false} />
      {/* Two-step verification guards signing in with a password; without one there is nothing to guard. */}
      {user.hasPassword !== false && <TwoStepSettings />}
      {!ingress && (
        <div>
          <button type="button" className="button-secondary" onClick={logout}>
            {t('account.signOut')}
          </button>
        </div>
      )}
    </div>
  )
}

/** Set a password (account without one, e.g. from Home Assistant) or change it. */
function PasswordForm({ hasPassword: initial }: { hasPassword: boolean }) {
  const t = useT()
  const [hasPassword, setHasPassword] = useState(initial)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  // On by default (spec/api.md §3.2): a new password usually means "keep the others out".
  const [signOutOthers, setSignOutOthers] = useState(true)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const { signedOut } = await api.post<{ signedOut?: number }>('/api/auth/password', {
        password: next,
        signOutOthers,
        ...(hasPassword ? { currentPassword: current } : {}),
      })
      setHasPassword(true)
      setCurrent('')
      setNext('')
      const n = signedOut ?? 0
      const text =
        n === 0
          ? t('account.password.saved')
          : n === 1
            ? t('account.password.savedSignedOutOne')
            : t('account.password.savedSignedOut', { n })
      setMessage({ ok: true, text })
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined
      const text =
        code === 'invalid_credentials'
          ? t('account.password.wrong')
          : code === 'invalid_body'
            ? t('account.password.tooShort')
            : errorText(err)
      setMessage({ ok: false, text })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="settings-form" onSubmit={submit}>
      <strong>{t(hasPassword ? 'account.password.change' : 'account.password.set')}</strong>
      {hasPassword && (
        <label className="settings-field">
          <span>{t('account.password.current')}</span>
          <input
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </label>
      )}
      <label className="settings-field">
        <span>{t('account.password.new')}</span>
        <input
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          required
        />
      </label>
      <div className="settings-field">
        <label className="reminder-switch">
          <input
            type="checkbox"
            checked={signOutOthers}
            onChange={(e) => setSignOutOthers(e.target.checked)}
          />
          {t('account.password.signOutOthers')}
        </label>
        <p className="muted">{t('account.password.signOutOthersHint')}</p>
      </div>
      <div>
        <button type="submit" className="button-primary" disabled={busy}>
          {t('account.password.save')}
        </button>
      </div>
      {message && <p className={message.ok ? 'muted' : 'error'}>{message.text}</p>}
    </form>
  )
}

interface ImportCounts {
  created: number
  updated: number
  unchanged: number
  /** Already on the server in a space where you may not edit (older servers: absent). */
  skipped?: number
}

interface ImportSummary {
  counts: Record<EntityType, ImportCounts>
  total: ImportCounts
}

/** The kinds counted after an import. */
const DATA_TYPES: EntityType[] = ['area', 'project', 'heading', 'task', 'checklistItem', 'tag']

/** Export and import of all data as one JSON file. */
function DataTab() {
  const t = useT()
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ name: string; body: unknown } | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ImportSummary | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function pick(file: File | undefined) {
    setResult(null)
    setError(null)
    setPending(null)
    if (input.current) input.current.value = ''
    if (!file) return
    try {
      setPending({ name: file.name, body: JSON.parse(await file.text()) })
    } catch {
      setError(t('data.import.failed', { reason: t('data.import.notJson') }))
    }
  }

  async function runImport() {
    if (!pending) return
    setBusy(true)
    setError(null)
    try {
      setResult(await api.post<ImportSummary>('/api/import?mode=merge', pending.body))
      setPending(null)
    } catch (err) {
      let reason = errorText(err)
      if (err instanceof ApiError && err.code === 'invalid_export') {
        reason = t('data.import.invalid', { issue: err.issues[0] ?? '?' })
      } else if (err instanceof ApiError && err.code === 'too_large') {
        reason = t('data.import.tooLarge')
      }
      setError(t('data.import.failed', { reason }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="settings-form data-tab">
      <section>
        <h2>{t('data.export.title')}</h2>
        <p className="muted">{t('data.export.intro')}</p>
        <a className="button-secondary" href={withBase('/api/export')} download>
          {t('data.export.button')}
        </a>
      </section>
      <section>
        <h2>{t('data.import.title')}</h2>
        <p className="muted">{t('data.import.intro')}</p>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        {!pending && (
          <div>
            <button
              type="button"
              className="button-secondary"
              onClick={() => input.current?.click()}
              disabled={busy}
            >
              {t('data.import.choose')}
            </button>
          </div>
        )}
        {pending && (
          <div className="data-confirm" role="alertdialog" aria-label={t('data.import.title')}>
            <p>{t('data.import.confirm', { name: pending.name })}</p>
            <div className="row">
              <button type="button" className="button-primary" onClick={runImport} disabled={busy}>
                {busy ? t('data.import.working') : t('data.import.confirmButton')}
              </button>
              <button
                type="button"
                className="link"
                onClick={() => setPending(null)}
                disabled={busy}
              >
                {t('data.import.cancel')}
              </button>
            </div>
          </div>
        )}
        {error && <p className="error">{error}</p>}
        {result && (
          <div role="status">
            <p>{t('data.import.done', { ...result.total })}</p>
            {(result.total.skipped ?? 0) > 0 && (
              <p className="muted">
                {t('data.import.skipped', { skipped: result.total.skipped ?? 0 })}
              </p>
            )}
            <table className="data-counts">
              <tbody>
                {DATA_TYPES.map((type) => {
                  const c = result.counts[type]
                  return (
                    <tr key={type}>
                      <th scope="row">{t(`data.type.${type}`)}</th>
                      <td>
                        {c.created} / {c.updated} / {c.unchanged}
                        {(result.total.skipped ?? 0) > 0 && ` / ${c.skipped ?? 0}`}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

function About() {
  const t = useT()
  return (
    <dl className="settings-about">
      <dt>{t('settings.version')}</dt>
      <dd>{__DINGEN_VERSION__}</dd>
      <dt>{t('settings.build')}</dt>
      <dd>{__DINGEN_BUILD__ ?? '–'}</dd>
      <dt>{t('settings.source')}</dt>
      <dd>
        <a href="https://github.com/KleijnICT/dingen-app" target="_blank" rel="noreferrer">
          github.com/KleijnICT/dingen-app
        </a>
      </dd>
    </dl>
  )
}
