import { Alert, Paper, Stack, Text, TextInput, Title } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import BusyButton from '../components/BusyButton'
import { useSystemInfo } from '../hooks/useSystemInfo'
import { ApiError, requestErrorText } from '../lib/api'
import { DEFAULT_DOCUMENT_TITLE } from '../lib/constants'
import { passwordCheckMessage } from '../lib/loginErrors'
import { loginTarget } from '../lib/loginTarget'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useSessionStore } from '../store/session'

export default function LoginPage() {
  const login = useSessionStore((s) => s.login)
  const sessionExpired = useSessionStore((s) => s.sessionExpired)
  const otherUser = useSessionStore((s) => s.otherUser)
  const lastUser = useSessionStore((s) => s.lastUser)
  const checkSession = useSessionStore((s) => s.checkSession)
  const queued = usePendingChangesStore((s) => s.changes.length)
  const navigate = useNavigate()
  const { state } = useLocation()
  const queryClient = useQueryClient()
  const systemInfoQuery = useSystemInfo()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  /** What is entered in the second step, or undefined in the first one. */
  const [otpCode, setOtpCode] = useState<string>()
  const otpField = useRef<HTMLInputElement>(null)
  const [cameBack, setCameBack] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submitting) return
    const code = otpCode?.replaceAll(/\s/g, '')
    if (code !== undefined && !/^\d{6}$/.test(code)) {
      setError('The code has 6 digits.')
      otpField.current?.focus()
      return
    }
    setError(null)
    setSubmitting(true)
    try {
      const userChanged = await login(username.trim(), password, code)
      if (userChanged) queryClient.clear()
      navigate(userChanged ? '/' : loginTarget(state), { replace: true })
    } catch (err) {
      const refused = passwordCheckMessage(err)
      if (refused) {
        setError(refused)
      } else if (err instanceof ApiError && err.otpRequired) {
        if (code !== undefined) setError(err.message)
        setOtpCode('')
        otpField.current?.focus()
      } else if (err instanceof ApiError && err.status === 401) {
        setOtpCode(undefined)
        setError('Wrong username or password. Try again.')
      } else if (err instanceof ApiError) {
        // The backend was reached and responded, but with something
        // other than "wrong credentials" or "rate limited" (e.g. a
        // malformed request or a 500) - reporting this as "Wrong
        // username or password" would be actively misleading, since
        // the credentials were never actually the problem.
        setError('Signing in failed. Try again.')
      } else {
        // fetch() rejects with a plain (non-ApiError) exception when
        // no response is received at all - backend unreachable, DNS
        // failure, TLS error, etc. Distinct from "wrong credentials"
        // for the same reason: the real problem is connectivity, not
        // the entered password.
        setError(requestErrorText(err))
      }
    } finally {
      setSubmitting(false)
    }
  }

  async function goOnAsOtherUser() {
    setError(null)
    setSubmitting(true)
    await checkSession(true)
    setSubmitting(false)
    if (useSessionStore.getState().status === 'authenticated') {
      queryClient.clear()
      navigate('/', { replace: true })
    } else {
      setError("The other user isn't signed in anymore, or the app doesn't answer. Sign in.")
    }
  }

  function goBack() {
    setOtpCode(undefined)
    setPassword('')
    setError(null)
    setCameBack(true)
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-950 px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <img src="/logo.svg" alt="" className="mx-auto mb-3 h-16 w-16" />
          <Title order={1} size="h3">
            {DEFAULT_DOCUMENT_TITLE}
          </Title>
          <Text c="dimmed" mih={24} truncate>
            {systemInfoQuery.data?.hostname}
          </Text>
        </div>

        {otherUser && (
          <Alert color="yellow" mb="md" py="xs">
            <Stack gap="xs" align="flex-start">
              <Text size="sm">
                Somebody else has signed in with this browser.{' '}
                {lastUser === null ? 'Sign in' : `Sign in as ${lastUser} to go on here`}, or go on as the other user.
                {queued > 0 &&
                  ` The ${queued === 1 ? 'queued change is' : `${queued} queued changes are`} only kept if you sign in as ${lastUser}.`}
              </Text>
              <BusyButton variant="default" size="xs" loading={submitting} onClick={() => void goOnAsOtherUser()}>
                Go on as the other user
              </BusyButton>
            </Stack>
          </Alert>
        )}
        {sessionExpired && !otherUser && (
          <Alert color="blue" mb="md" py="xs">
            Your session expired. Sign in again.
          </Alert>
        )}

        <Paper component="form" onSubmit={handleSubmit} withBorder p="lg">
          <Stack gap="md">
            {otpCode === undefined ? (
              <>
                <TextInput
                  label="Username"
                  name="username"
                  autoComplete="username"
                  autoFocus={cameBack}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  withAsterisk={false}
                  size="sm"
                />
                <TextInput
                  label="Password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  withAsterisk={false}
                  size="sm"
                />
              </>
            ) : (
              <TextInput
                key="code"
                ref={otpField}
                label="One-time code"
                description={`Enter the code that your authenticator app shows for ${username}.`}
                name="one-time-code"
                autoComplete="one-time-code"
                inputMode="numeric"
                autoFocus
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                required
                withAsterisk={false}
                size="sm"
              />
            )}
            {error && (
              <Alert color="red" py="xs">
                {error}
              </Alert>
            )}
            <BusyButton type="submit" size="sm" fullWidth loading={submitting}>
              Sign in
            </BusyButton>
            {otpCode !== undefined && (
              <BusyButton variant="subtle" size="sm" fullWidth loading={submitting} onClick={goBack}>
                Back
              </BusyButton>
            )}
          </Stack>
        </Paper>
      </div>
    </main>
  )
}
