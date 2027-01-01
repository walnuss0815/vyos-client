import { Alert, Button, Paper, Stack, Text, TextInput, Title } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSystemInfo } from '../hooks/useSystemInfo'
import { ApiError } from '../lib/api'
import { DEFAULT_DOCUMENT_TITLE } from '../lib/constants'
import { loginTarget } from '../lib/loginTarget'
import { useSessionStore } from '../store/session'

export default function LoginPage() {
  const login = useSessionStore((s) => s.login)
  const sessionExpired = useSessionStore((s) => s.sessionExpired)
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
      if (err instanceof ApiError && err.status === 429) {
        setError('Too many failed attempts. Please wait before trying again.')
      } else if (err instanceof ApiError && err.otpRequired) {
        if (code !== undefined) setError(err.message)
        setOtpCode('')
        otpField.current?.focus()
      } else if (err instanceof ApiError && err.status === 401) {
        setOtpCode(undefined)
        setError('Invalid username or password.')
      } else if (err instanceof ApiError && err.status === 503) {
        // Distinct from "wrong credentials": the backend was reached,
        // but (when AUTH_MODE=vyos-users) it couldn't reach VyOS's own
        // API to verify them. Telling someone their password is wrong
        // when the real problem is VyOS being unreachable would send
        // them down the wrong troubleshooting path.
        setError("Unable to verify credentials right now — the router's API might be unreachable. Please try again shortly.")
      } else if (err instanceof ApiError) {
        // The backend was reached and responded, but with something
        // other than "wrong credentials" or "rate limited" (e.g. a
        // malformed request or a 500) - reporting this as "Invalid
        // username or password" would be actively misleading, since
        // the credentials were never actually the problem.
        setError('An unexpected error occurred. Please try again.')
      } else {
        // fetch() rejects with a plain (non-ApiError) exception when
        // no response is received at all - backend unreachable, DNS
        // failure, TLS error, etc. Distinct from "wrong credentials"
        // for the same reason: the real problem is connectivity, not
        // the entered password.
        setError('Unable to reach the server. Please check your connection and try again.')
      }
    } finally {
      setSubmitting(false)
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

        {sessionExpired && (
          <Alert color="yellow" mb="md" py="xs">
            Your session expired. Please sign in again.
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
            <Button type="submit" size="sm" fullWidth disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </Button>
            {otpCode !== undefined && (
              <Button variant="subtle" size="sm" fullWidth disabled={submitting} onClick={goBack}>
                Back
              </Button>
            )}
          </Stack>
        </Paper>
      </div>
    </main>
  )
}
