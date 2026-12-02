import { toCalendarDate } from '@dingen/core'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { AuthScreen } from './AuthScreen.js'
import { type AuthStatus, api, errorText, type User } from './api.js'
import { ConnectScreen } from './ConnectScreen.js'
import { connectRequestFromLocation } from './connect.js'
import { useT } from './i18n/index.js'
import { reloadForOutdated } from './pwa.js'
import { resetFromSearch } from './reset.js'
import { Shell } from './Shell.js'
import { EngineContext, useBuildWorkspace, WorkspaceContext } from './store/context.js'
import { SyncEngine } from './store/engine.js'

type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'anonymous'; status: AuthStatus }
  | { kind: 'signedIn'; user: User; engine: SyncEngine }

export function App() {
  const t = useT()
  const [state, setState] = useState<State>({ kind: 'loading' })
  // An app asked to connect (OAuth): after signing in, the consent screen comes first.
  const [connectRequest, setConnectRequest] = useState(() =>
    connectRequestFromLocation(window.location),
  )
  // signIn and bootstrap refer to each other; the ref breaks the cycle.
  const bootstrapRef = useRef<() => Promise<void>>(async () => {})

  const signIn = useCallback((user: User) => {
    const engine = new SyncEngine({ userId: user.id })
    engine.onUnauthorized = () => {
      engine.stop()
      void bootstrapRef.current()
    }
    // The server needs a newer app (sync protocol): reload to get it.
    engine.onOutdated = () => reloadForOutdated()
    void engine.start()
    setState({ kind: 'signedIn', user, engine })
  }, [])

  const bootstrap = useCallback(async () => {
    try {
      const status = await api.get<AuthStatus>('/api/auth/status')
      // A reset link shows "Choose a new password", also to someone signed in.
      if (resetFromSearch(window.location.search)) {
        setState({ kind: 'anonymous', status })
        return
      }
      try {
        const { user } = await api.get<{ user: User }>('/api/auth/me')
        signIn(user)
      } catch {
        setState({ kind: 'anonymous', status })
      }
    } catch (err) {
      setState({ kind: 'error', message: errorText(err) })
    }
  }, [signIn])

  bootstrapRef.current = bootstrap

  useEffect(() => {
    void bootstrap()
  }, [bootstrap])

  useEffect(() => {
    if (state.kind !== 'signedIn') return
    const { engine } = state
    return () => engine.stop()
  }, [state])

  switch (state.kind) {
    case 'loading':
      return (
        <main className="shell">
          <p className="muted">{t('app.loading')}</p>
        </main>
      )
    case 'error':
      return (
        <main className="shell">
          <p className="error">{state.message}</p>
        </main>
      )
    case 'anonymous':
      return <AuthScreen status={state.status} onSignedIn={signIn} />
    case 'signedIn':
      return (
        <EngineContext.Provider value={state.engine}>
          {connectRequest ? (
            <WithWorkspace>
              <ConnectScreen
                requestId={connectRequest}
                onClose={() => {
                  window.history.replaceState(null, '', '/')
                  setConnectRequest(null)
                }}
              />
            </WithWorkspace>
          ) : (
            <Shell user={state.user} onSignedOut={() => void bootstrap()} />
          )}
        </EngineContext.Provider>
      )
  }
}

/** The lists outside the Shell, for the consent screen's grant picker. */
function WithWorkspace({ children }: { children: ReactNode }) {
  const ws = useBuildWorkspace(toCalendarDate())
  return <WorkspaceContext.Provider value={ws}>{children}</WorkspaceContext.Provider>
}
