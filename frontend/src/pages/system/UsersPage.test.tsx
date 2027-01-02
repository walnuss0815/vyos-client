import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { otpCode } from '../../lib/otp'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { useSessionStore } from '../../store/session'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import UsersPage from './UsersPage'

const SYSTEM = {
  login: {
    user: {
      admin: {
        'full-name': 'Administrator',
        authentication: {
          'encrypted-password': '••••••••',
          'public-keys': { 'admin@laptop': { key: '••••••••', type: 'ssh-ed25519' } },
        },
      },
      guest: { disable: {}, authentication: { 'encrypted-password': '••••••••' } },
    },
  },
}
const userPath = (name: string, ...rest: string[]) => ['system', 'login', 'user', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  useSessionStore.setState({ user: 'admin', staticLogin: false, status: 'authenticated' })
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SYSTEM })))
})

async function openForm(button: string) {
  renderWithProviders(<UsersPage />)
  await userEvent.click(await screen.findByRole('button', { name: button }))
  await screen.findByRole('dialog')
}

describe('UsersPage', () => {
  it('lists the users and warns about locking oneself out', async () => {
    renderWithProviders(<UsersPage />)
    expect(await screen.findByRole('row', { name: /^admin\s*You Administrator set admin@laptop/ })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /^guest\s*Disabled/ })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(/you are locked out/)
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<UsersPage />)
    expect(await screen.findByText(/failed to load system configuration/i)).toBeInTheDocument()
  })

  it('adds a user with only a name', async () => {
    await openForm('Add user')
    await fill(field('Name'), 'bob')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: userPath('bob') }])
  })

  it('adds a user with a password and a key', async () => {
    await openForm('Add user')
    await fill(field('Name'), 'bob')
    await fill(screen.getByLabelText('Password'), 'secret123')
    await click('Add SSH key')
    await click('Queue changes')
    expect(field('Key name')).toHaveAccessibleDescription('Enter a name.')
    expect(queuedOps()).toEqual([])

    await fill(field('Key name'), 'bob@laptop')
    await fill(field('Public key'), 'ssh-ed25519 AAAA bob@laptop')
    expect(field('Public key')).toHaveAccessibleDescription(/only the long middle part/)
    await fill(field('Public key'), 'AAAA')
    await click('Queue changes')
    const key = userPath('bob', 'authentication', 'public-keys', 'bob@laptop')
    expect(queuedOps()).toEqual([
      { op: 'set', path: userPath('bob', 'authentication', 'plaintext-password'), value: 'secret123' },
      { op: 'set', path: [...key, 'type'], value: 'ssh-ed25519' },
      { op: 'set', path: [...key, 'key'], value: 'AAAA' },
    ])
    expect(screen.getByRole('row', { name: /^bob\s*New set bob@laptop/ })).toBeInTheDocument()
    // The queued key is not lost when the user is opened again.
    await click('Edit user bob')
    expect(field('Public key')).toHaveAttribute('placeholder', 'Set, leave blank to keep')
  })

  it.each([
    ['admin', 'admin already exists. Enter another one.'],
    ['a b', 'Use only letters, digits, dots, - and _.'],
  ])('rejects the name %s', async (name, error) => {
    await openForm('Add user')
    await fill(field('Name'), name)
    expect(field('Name')).toHaveAccessibleDescription(error)
  })

  it('removes a password and a key', async () => {
    useSessionStore.setState({ user: 'someone' })
    await openForm('Edit user admin')
    await click('Remove Password')
    await click('Remove SSH key 1')
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: userPath('admin', 'authentication', 'encrypted-password') },
      { op: 'delete', path: userPath('admin', 'authentication', 'public-keys', 'admin@laptop') },
    ])
  })

  it('does not take a user for your own if the app has its own login', async () => {
    useSessionStore.setState({ staticLogin: true })
    await openForm('Edit user admin')
    await click('Remove Password')
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('You')).not.toBeInTheDocument()
    expect(screen.queryByText(/also the logins for this app/)).not.toBeInTheDocument()
  })

  it('warns before every change that can lock oneself out', async () => {
    await openForm('Edit user admin')
    const warning = () => within(screen.getByRole('dialog')).queryByRole('alert')
    expect(warning()).not.toBeInTheDocument()

    await fill(screen.getByLabelText('Password'), 'new')
    expect(warning()).toHaveTextContent(/only sign in with the new password/)
    await userEvent.clear(screen.getByLabelText('Password'))
    await click('Remove Password')
    expect(warning()).toHaveTextContent(/can't sign in to this app any more/)
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this user' }))
    expect(warning()).toHaveTextContent(/Once it is disabled/)
  })

  it('asks before it deletes your own user, but not for others', async () => {
    renderWithProviders(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete user guest' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: userPath('guest') }])

    await click('Delete user admin')
    expect(screen.getByRole('dialog', { name: 'Delete user admin?' })).toHaveTextContent(/can't sign in with it any more/)
    expect(queuedOps()).toHaveLength(1)
    await click('Delete')
    await waitFor(() => expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: userPath('admin') }))
  })

  it('asks before it enables a user that can sign in, and writes the option of that user', async () => {
    renderWithProviders(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Enable user guest' }))
    expect(screen.getByRole('dialog', { name: 'Enable user guest?' })).toHaveTextContent(
      /guest can sign in again, with its password or SSH keys/,
    )
    expect(queuedOps()).toEqual([])
    await click('Cancel')
    expect(queuedOps()).toEqual([])
    await click('Enable user guest')
    await click('Enable')
    expect(queuedOps()).toEqual([{ op: 'delete', path: userPath('guest', 'disable') }])
  })

  it('enables a user without a way to sign in at once', async () => {
    const login = { user: { ...SYSTEM.login.user, temp: { disable: {} } } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { login } })))
    renderWithProviders(<UsersPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Enable user temp' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: userPath('temp', 'disable') }])
  })

  describe('with its own login', () => {
    const LAST = /admin is the last user who can sign in to the router, over SSH and at the console\. After it is (disabled|deleted)/
    const AND_ADD = /This app still works with its own login, so you can add one here\./
    beforeEach(() => useSessionStore.setState({ staticLogin: true, user: 'static' }))

    it('asks before the last user who can sign in is disabled or deleted, in the table and the form', async () => {
      renderWithProviders(<UsersPage />)
      await userEvent.click(await screen.findByRole('button', { name: 'Disable user admin' }))
      expect(screen.getByRole('dialog', { name: 'Disable user admin?' })).toHaveTextContent(LAST)
      await click('Cancel')
      await click('Delete user admin')
      expect(screen.getByRole('dialog', { name: 'Delete user admin?' })).toHaveTextContent(LAST)
      await click('Cancel')
      expect(queuedOps()).toEqual([])

      await click('Edit user admin')
      expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this user' }))
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(LAST)
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(AND_ADD)
    })

    it('asks in the form when the password and the keys of the last user are removed', async () => {
      await openForm('Edit user admin')
      const alert = () => within(screen.getByRole('dialog')).queryByRole('alert')
      await click('Remove Password')
      expect(alert()).not.toBeInTheDocument()
      await click('Remove SSH key 1')
      expect(alert()).toHaveTextContent(/After its password and SSH keys are removed, nobody can/)
      expect(alert()).toHaveTextContent(AND_ADD)
      // Keeping the password is a way to sign in.
      await click('Keep Password')
      expect(alert()).not.toBeInTheDocument()
    })

    it('does not ask if another enabled user can sign in, and counts a queued change', async () => {
      const user = { ...SYSTEM.login.user, root2: { authentication: { 'public-keys': { k: { key: 'x', type: 'ssh-rsa' } } } } }
      server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { login: { user } } })))
      renderWithProviders(<UsersPage />)
      await userEvent.click(await screen.findByRole('button', { name: 'Disable user admin' }))
      expect(queuedOps()).toEqual([{ op: 'set', path: userPath('admin', 'disable') }])
      // The other one is now the last.
      await click('Delete user root2')
      expect(screen.getByRole('dialog')).toHaveTextContent(/root2 is the last user who can sign in to the router/)
    })

    it('asks in the form before a disabled user is enabled', async () => {
      await openForm('Edit user guest')
      expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole('checkbox', { name: 'Disable this user' }))
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(/guest can sign in again/)
    })
  })

  it('asks before it disables your own user', async () => {
    renderWithProviders(<UsersPage />)
    await screen.findByRole('button', { name: 'Enable user guest' })
    await click('Disable user admin')
    expect(screen.getByRole('dialog', { name: 'Disable user admin?' })).toHaveTextContent(/you can't sign in any more/)
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps().at(-1)).toEqual({ op: 'set', path: userPath('admin', 'disable') })
  })

  describe('one-time codes', () => {
    const key = userPath('admin', 'authentication', 'otp', 'key')

    it('are only queued after a right code, and the secret is shown once', async () => {
      await openForm('Edit user admin')
      await click('One-time code')
      await click('Set up one-time code')
      const secret = screen.getByText(/^[A-Z2-7]{32}$/).textContent!
      expect(screen.getByRole('img', { name: 'QR code for the authenticator app' })).toBeInTheDocument()
      expect(screen.getByText(/Over SSH and at the console, type the code right behind the password/)).toHaveTextContent(
        /This app asks for it separately\./,
      )
      expect(screen.getByRole('button', { name: /How many logins over SSH.*This app has its own limit/ })).toBeInTheDocument()

      await click('Queue changes')
      expect(field('Code from the app')).toHaveAccessibleDescription(/Enter the code/)
      const right = await otpCode(secret, Math.floor(Date.now() / 30_000))
      await fill(field('Code from the app'), String((Number(right) + 1) % 1_000_000).padStart(6, '0'))
      await waitFor(() => expect(field('Code from the app')).toHaveAccessibleDescription(/This code is wrong/))
      await click('Queue changes')
      expect(queuedOps()).toEqual([])

      await fill(field('Code from the app'), `${right.slice(0, 3)} ${right.slice(3)}`)
      expect(await screen.findByText('The code is right.')).toBeInTheDocument()
      await click('Queue changes')
      expect(queuedOps()).toEqual([{ op: 'set', path: key, value: secret }])
      expect(sessionStorage.getItem('vyos-client-pending-changes')).not.toContain(secret)

      expect(screen.getByRole('row', { name: /^admin\s*You\s*One-time code/ })).toBeInTheDocument()
      await click('Edit user admin')
      expect(screen.getByRole('button', { name: 'Replace one-time code' })).toBeInTheDocument()
      expect(document.body).not.toHaveTextContent(secret)
      await click('Remove one-time code')
      await click('Queue changes')
      expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: key.slice(0, -1) })
    })

    it('are not asked for by this app if it has its own login', async () => {
      useSessionStore.setState({ staticLogin: true })
      await openForm('Edit user admin')
      await click('One-time code')
      await click('Set up one-time code')
      expect(screen.getByText(/Over SSH and at the console, type the code/)).not.toHaveTextContent(/This app/)
      expect(screen.getByRole('button', { name: /How many logins over SSH.*next to it\.$/ })).toBeInTheDocument()
    })
  })

  it('says what happens to a user who becomes an operator', async () => {
    server.use(
      http.get('/api/config/tree', () =>
        HttpResponse.json({ data: { login: { ...SYSTEM.login, 'operator-group': { helpdesk: {} } } } }),
      ),
    )
    await openForm('Edit user admin')
    await click('Operator')
    await userEvent.type(screen.getByRole('combobox', { name: 'Operator groups' }), 'helpdesk{Enter}')
    expect(screen.getByText(/As an operator, you can't sign in to this app/)).toBeInTheDocument()
    expect(screen.getByText(/leaves this user its administrator rights/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: userPath('admin', 'operator', 'group'), value: 'helpdesk', additive: true },
    ])
  })
})

it('has no operators on a router without them', async () => {
  routerHas(['full-name', 'home-directory'].map((option) => `system login user * ${option}`))
  await openForm('Edit user guest')
  expect(screen.getByText('Other options')).toBeInTheDocument()
  expect(screen.queryByText('Operator')).not.toBeInTheDocument()
})
