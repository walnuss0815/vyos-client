import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import { useSessionStore } from '../store/session'
import LoginPage from './LoginPage'

beforeEach(() => {
  useSessionStore.setState({ user: null, status: 'unknown', sessionExpired: false })
})

function renderLoginPage() {
  return renderWithProviders(<LoginPage />)
}

describe('LoginPage', () => {
  it('logs in successfully with correct credentials', async () => {
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText(/username/i), 'admin')
    await user.type(screen.getByLabelText(/password/i), 'correct-password')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(useSessionStore.getState().status).toBe('authenticated')
    })
    expect(useSessionStore.getState().user).toBe('admin')
  })

  it('ignores the blank that a phone adds after the name', async () => {
    renderLoginPage()
    await userEvent.type(screen.getByLabelText('Username'), 'admin ')
    await userEvent.type(screen.getByLabelText('Password'), 'correct-password{Enter}')
    await waitFor(() => expect(useSessionStore.getState().user).toBe('admin'))
  })

  it('shows an error for wrong credentials', async () => {
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText(/username/i), 'admin')
    await user.type(screen.getByLabelText(/password/i), 'wrong-password')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid username or password/i)
    expect(useSessionStore.getState().status).toBe('unknown')
  })

  // Regression test: a fetch failure before any response is received
  // (backend unreachable, DNS failure, TLS error) throws a plain
  // TypeError, not an ApiError - it used to fall into the same
  // "Invalid username or password" branch as genuinely wrong
  // credentials, which is actively misleading when the real problem is
  // that the backend can't be reached at all.
  it('shows a distinct message for a network error (backend unreachable)', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.error()))
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText(/username/i), 'admin')
    await user.type(screen.getByLabelText(/password/i), 'whatever')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to reach the server/i)
  })

  // Regression test: a genuine backend error (500) also used to be
  // misreported as "Invalid username or password", even though the
  // backend was reached and the credentials were never actually
  // checked.
  it('shows a distinct message for an unexpected server error (500)', async () => {
    server.use(
      http.post('/api/auth/login', () => HttpResponse.json({ error: 'boom' }, { status: 500 })),
    )
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText(/username/i), 'admin')
    await user.type(screen.getByLabelText(/password/i), 'whatever')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).not.toHaveTextContent(/invalid username or password/i)
    expect(alert).toHaveTextContent(/unexpected error/i)
  })

  // Regression coverage for the AUTH_MODE=vyos-users backend-
  // unreachable case (see docs/security.md and backend's
  // auth.ErrAuthBackendUnavailable): must not be reported as
  // "invalid username or password", since the credentials themselves
  // were never actually checked.
  it('shows a distinct message when VyOS is unreachable (503)', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({ error: 'unable to verify credentials right now' }, { status: 503 }),
      ),
    )
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText(/username/i), 'alice')
    await user.type(screen.getByLabelText(/password/i), 'whatever')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    const alert = await screen.findByRole('alert')
    expect(alert).not.toHaveTextContent(/invalid username or password/i)
    expect(alert).toHaveTextContent(/unable to verify credentials/i)
  })

  it('shows a rate-limit specific message on 429', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({ error: 'too many failed login attempts, try again later' }, { status: 429 }),
      ),
    )
    const user = userEvent.setup()
    renderLoginPage()

    await user.type(screen.getByLabelText(/username/i), 'admin')
    await user.type(screen.getByLabelText(/password/i), 'whatever')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/too many failed attempts/i)
  })

  it("shows the app's name, and the router's hostname once it loads", async () => {
    server.use(
      http.get('/api/system/info', () =>
        HttpResponse.json({ hostname: 'my-router', version: '1.5' }),
      ),
    )
    renderLoginPage()
    expect(screen.getByRole('heading', { name: 'VyOS Client' })).toBeInTheDocument()
    expect(await screen.findByText('my-router')).toBeInTheDocument()
  })

  it('lets password managers fill the form', () => {
    renderLoginPage()
    expect(screen.getByLabelText('Username')).toHaveAttribute('autocomplete', 'username')
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password')
  })

  it('shows a "session expired" message when sessionExpired is set', () => {
    useSessionStore.setState({ sessionExpired: true })
    renderLoginPage()
    expect(screen.getByRole('alert')).toHaveTextContent(/session expired/i)
  })

  it('does not show a "session expired" message on an ordinary (first) visit', () => {
    renderLoginPage()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('clears the "session expired" message once logged in', async () => {
    useSessionStore.setState({ sessionExpired: true })
    const user = userEvent.setup()
    renderLoginPage()
    expect(screen.getByRole('alert')).toHaveTextContent(/session expired/i)

    await user.type(screen.getByLabelText(/username/i), 'admin')
    await user.type(screen.getByLabelText(/password/i), 'correct-password')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(useSessionStore.getState().sessionExpired).toBe(false)
    })
  })

  describe('one-time codes', () => {
    const WRONG = 'This one-time code is wrong.'
    let requests: unknown[]

    /** Signs in as alice, who needs the code 123456, up to the second step. */
    async function openSecondStep() {
      requests = []
      server.use(
        http.post('/api/auth/login', async ({ request }) => {
          const body = (await request.json()) as { password: string; otpCode?: string }
          requests.push(body)
          if (body.password !== 'pw') return HttpResponse.json({ error: 'invalid credentials' }, { status: 401 })
          if (body.otpCode === '123456') return HttpResponse.json({ user: 'alice' })
          return HttpResponse.json({ error: body.otpCode ? WRONG : 'Enter the code.', otpRequired: true }, { status: 401 })
        }),
      )
      renderLoginPage()
      await userEvent.type(screen.getByLabelText('Username'), 'alice')
      await userEvent.type(screen.getByLabelText('Password'), 'pw{Enter}')
      return screen.findByLabelText('One-time code')
    }

    it('are asked for after the right password', async () => {
      const code = await openSecondStep()
      expect(requests).toEqual([{ username: 'alice', password: 'pw' }])
      expect(code).toHaveFocus()
      expect(code).toHaveAttribute('inputmode', 'numeric')
      expect(code).toHaveAttribute('autocomplete', 'one-time-code')
      expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()

      await userEvent.type(code, '123 456{Enter}')
      await waitFor(() => expect(useSessionStore.getState().user).toBe('alice'))
      expect(requests.at(-1)).toEqual({ username: 'alice', password: 'pw', otpCode: '123456' })
    })

    it('can be entered again after a wrong one', async () => {
      const code = await openSecondStep()
      await userEvent.type(code, '654321')
      await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(WRONG)
      expect(code).toHaveValue('')
      await waitFor(() => expect(code).toHaveFocus())
      await userEvent.keyboard('123456{Enter}')
      await waitFor(() => expect(useSessionStore.getState().user).toBe('alice'))
    })

    it('are only sent if they are complete, because wrong ones count as failed logins', async () => {
      const code = await openSecondStep()
      await userEvent.type(code, '12345{Enter}')
      expect(await screen.findByRole('alert')).toHaveTextContent('The code has 6 digits.')
      expect(requests).toHaveLength(1)
    })

    it('have a way back to the name and the password', async () => {
      const code = await openSecondStep()
      await userEvent.type(code, '654321{Enter}')
      await screen.findByRole('alert')
      await userEvent.click(screen.getByRole('button', { name: 'Back' }))
      expect(screen.getByLabelText('Username')).toHaveFocus()
      expect(screen.getByLabelText('Username')).toHaveValue('alice')
      expect(screen.getByLabelText('Password')).toHaveValue('')
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('One-time code')).not.toBeInTheDocument()
    })

    it('go back to the first step if the password is no longer right', async () => {
      const code = await openSecondStep()
      server.use(http.post('/api/auth/login', () => HttpResponse.json({ error: 'invalid credentials' }, { status: 401 })))
      await userEvent.type(code, '123456{Enter}')
      expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password.')
      expect(screen.getByLabelText('Password')).toBeInTheDocument()
    })
  })
})
