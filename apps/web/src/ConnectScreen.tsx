import { type AgentGrant, APP_NAME } from '@dingen/core'
import { useEffect, useState } from 'react'
import { ApiError, api, errorText } from './api.js'
import { GrantPicker } from './components/AgentSettings.js'
import { AppMark } from './components/AppMark.js'
import { useT } from './i18n/index.js'

/** What the server tells the consent screen about a request (routes/oauth.ts). */
export interface ConnectRequest {
  client: { name: string; kind: 'registered' | 'document' }
  /** Where the answer goes: the host the user should recognise. */
  redirectHost: string
  /** The answer goes to an app on this computer. */
  loopback: boolean
  /** For a client known by its document: the host that published it. */
  clientHost: string | null
  expiresAt: string
}

/** A new connection may edit everything by default (decision 2); the owner narrows it here. */
export const DEFAULT_GRANTS: AgentGrant[] = [{ scope: 'all', level: 'edit' }]

type Load =
  | { kind: 'loading' }
  | { kind: 'gone' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; request: ConnectRequest }

/**
 * "Connect an app": shown after an app such as Claude asked to sign in with
 * OAuth. The owner sees where the answer goes, chooses what the new agent may
 * reach, and allows or denies; either way the browser returns to the app.
 */
export function ConnectScreen({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const t = useT()
  const [load, setLoad] = useState<Load>({ kind: 'loading' })
  const [grants, setGrants] = useState<AgentGrant[]>(DEFAULT_GRANTS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    api
      .get<ConnectRequest>(`/api/oauth/requests/${encodeURIComponent(requestId)}`)
      .then((request) => live && setLoad({ kind: 'ready', request }))
      .catch((err) => {
        if (!live) return
        if (err instanceof ApiError && err.status === 404) setLoad({ kind: 'gone' })
        else setLoad({ kind: 'error', message: errorText(err) })
      })
    return () => {
      live = false
    }
  }, [requestId])

  async function answer(allow: boolean) {
    setBusy(true)
    setError(null)
    try {
      const { redirect } = await api.post<{ redirect: string }>(
        `/api/oauth/requests/${encodeURIComponent(requestId)}`,
        allow ? { allow: true, grants } : { allow: false },
      )
      window.location.assign(redirect)
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setLoad({ kind: 'gone' })
      else setError(errorText(err))
      setBusy(false)
    }
  }

  if (load.kind === 'loading')
    return (
      <main className="shell auth-shell">
        <p className="muted">{t('app.loading')}</p>
      </main>
    )

  if (load.kind !== 'ready')
    return (
      <main className="shell auth-shell">
        <div className="card connect-screen">
          <AuthBrand />
          <h1>{t('connect.title')}</h1>
          <p className={load.kind === 'error' ? 'error' : 'muted'}>
            {load.kind === 'error' ? load.message : t('connect.gone')}
          </p>
          <button type="button" className="link" onClick={onClose}>
            {t('connect.toApp')}
          </button>
        </div>
      </main>
    )

  const { request } = load
  return (
    <main className="shell auth-shell">
      <div className="card connect-screen">
        <AuthBrand />
        <h1>{t('connect.title')}</h1>
        {/* The address is what can be trusted; the name is whatever the app claims. */}
        <p className="connect-host">
          {request.loopback
            ? t('connect.toThisComputer')
            : t('connect.to', { host: request.redirectHost })}
        </p>
        <p className="muted small">
          {request.clientHost
            ? t('connect.claimsFrom', { name: request.client.name, host: request.clientHost })
            : t('connect.claims', { name: request.client.name })}
        </p>
        {request.loopback && <p className="connect-warning">{t('connect.loopbackWarning')}</p>}
        <p className="muted">{t('connect.intro')}</p>

        <GrantPicker grants={grants} onChange={setGrants} />

        {error && <p className="error">{error}</p>}
        <div className="row connect-actions">
          <button type="button" className="link" onClick={() => void answer(false)} disabled={busy}>
            {t('connect.deny')}
          </button>
          <button
            type="button"
            className="button-primary"
            onClick={() => void answer(true)}
            disabled={busy || grants.length === 0}
          >
            {t('connect.allow')}
          </button>
        </div>
        <p className="muted small">{t('connect.later')}</p>
      </div>
    </main>
  )
}

/** The icon and the name above the question, as on the sign-in screen. */
function AuthBrand() {
  return (
    <p className="auth-brand">
      <AppMark size={24} />
      {APP_NAME}
    </p>
  )
}
