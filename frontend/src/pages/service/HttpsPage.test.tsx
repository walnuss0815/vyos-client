import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import HttpsPage from './HttpsPage'

const SERVICE = { https: { api: { rest: {}, keys: { id: { app: { key: 'super-secret' } } } } } }
const PATH = ['service', 'https']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
const load = (data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? data : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

async function open() {
  renderWithProviders(<HttpsPage />)
  await screen.findByText('app')
}

describe('HttpsPage', () => {
  it('shows the keys without their value, and warns about losing access', async () => {
    await open()
    expect(screen.queryByText('super-secret')).not.toBeInTheDocument()
    expect(screen.getByText(/A wrong address, port, VRF, client list or key cuts it off/)).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<HttpsPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('adds a key, which is never shown as plain text', async () => {
    await open()
    await click('Add key')
    await fill(field('Name'), 'monitoring')
    await queueDrawer()
    const key = screen.getByLabelText(/^Key/)
    expect(key).toHaveAccessibleDescription('Enter a key.')
    expect(key).toHaveAttribute('type', 'password')
    await fill(key, 'abc')
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'api', 'keys', 'id', 'monitoring', 'key'], value: 'abc' },
    ])
  })

  it('warns before a key is replaced or deleted, without claiming to know which one the app uses', async () => {
    await open()
    await click('Edit API key app')
    expect(drawer().getByText(/^If this app uses this key/)).toBeInTheDocument()
    await click('Cancel')
    await click('Delete API key app')
    expect(drawer().getByText(/^If this app uses this key/)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await userEvent.click(drawer().getByRole('button', { name: 'Delete' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...PATH, 'api', 'keys', 'id', 'app'] }])
  })

  it('queues settings, with GraphQL options only while it is on', async () => {
    await open()
    await fill(field('Port'), '8443')
    expect(screen.queryByRole('combobox', { name: 'Login with' })).not.toBeInTheDocument()
    await check('Offer the GraphQL API')
    await userEvent.selectOptions(choice('Login with'), 'token')
    await check('TLS 1.3')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'port'], value: '8443' },
      { op: 'set', path: [...PATH, 'tls-version'], value: '1.3', additive: true },
      { op: 'set', path: [...PATH, 'api', 'graphql'] },
      { op: 'set', path: [...PATH, 'api', 'graphql', 'authentication', 'type'], value: 'token' },
    ])
  })

  it('says that the app is locked out if everyone needs a certificate', async () => {
    await open()
    const mode = choice('Ask clients for a certificate')
    await userEvent.selectOptions(mode, 'optional')
    expect(mode).toHaveAccessibleDescription('Enter the CA certificate above.')
    expect(screen.getByText(/Every certificate that this CA has signed/)).toBeInTheDocument()
    expect(screen.queryByText(/loses access to the router with the commit/)).not.toBeInTheDocument()
    await userEvent.selectOptions(mode, 'required')
    expect(screen.getByText(/loses access to the router with the commit, for certain/)).toBeInTheDocument()
    await fill(choice('CA certificate'), 'clients')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'certificates', 'ca-certificate'], value: 'clients' },
      { op: 'set', path: [...PATH, 'certificates', 'verify-client'], value: 'required' },
    ])
  })

  it('accepts tokens of a login service only for an audience', async () => {
    await open()
    await click('Tokens instead of API keys')
    await fill(field('OpenID Connect issuer'), 'https://login.example.com')
    expect(screen.getByText(/still needs its API key, so keep that/)).toBeInTheDocument()
    await click('Queue changes')
    expect(field('Audience')).toHaveAccessibleDescription('Enter an audience.')
    await fill(field('Audience'), 'vyos-api')
    await fill(field('Own tokens valid for (seconds)'), '600')
    await click('Queue changes')
    const auth = [...PATH, 'api', 'rest', 'authentication']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...auth, 'expiration'], value: '600' },
      { op: 'set', path: [...auth, 'oidc', 'issuer'], value: 'https://login.example.com' },
      { op: 'set', path: [...auth, 'oidc', 'audience'], value: 'vyos-api' },
    ])
  })

  it('names the consequence before it is removed', async () => {
    await open()
    await click('Remove HTTPS API')
    expect(drawer().getByText(/stops working without it/)).toBeInTheDocument()
    await userEvent.click(drawer().getByRole('button', { name: 'Remove' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: PATH }])
  })
})
