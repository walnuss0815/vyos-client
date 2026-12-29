import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import App from './App'
import { useSessionStore } from './store/session'
import { server } from './test/mocks/server'
import { createTestQueryClient, renderWithProviders } from './test/testUtils'

function Address() {
  const { pathname, search, hash } = useLocation()
  return <p data-testid="address">{pathname + search + hash}</p>
}

function renderApp(route: string, queryClient = createTestQueryClient()) {
  return renderWithProviders(
    <>
      <App />
      <Address />
    </>,
    { route, queryClient },
  )
}

const address = () => screen.getByTestId('address').textContent

beforeEach(() => {
  sessionStorage.clear()
  useSessionStore.setState({
    user: 'admin',
    lastUser: 'admin',
    status: 'authenticated',
    sessionExpired: false,
    signedOut: false,
  })
  server.use(http.get('/api/*', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
})

it("opens an area's first tab from its bare URL", async () => {
  renderApp('/nat')
  expect(await screen.findByRole('link', { name: 'Source', current: 'page' })).toBeVisible()
})

it.each([
  ['/routes', '/protocols/live', 'Protocols'],
  ['/routes/ospf?a=1#b', '/protocols/ospf?a=1#b', 'Protocols'],
  ['/routes/bgp', '/protocols/bgp/neighbors', 'BGP'],
  ['/protocols/bgp', '/protocols/bgp/neighbors', 'BGP'],
  ['/dhcp', '/service/dhcp-server/networks', 'DHCP server'],
  ['/dhcp/networks', '/service/dhcp-server/networks', 'DHCP server'],
  ['/dhcp/leases?a=1#b', '/service/dhcp-server/leases?a=1#b', 'DHCP server'],
  ['/service/dhcpv6-server', '/service/dhcpv6-server/networks', 'DHCPv6 server'],
  ['/service/dhcpv6-server/my%20LAN', '/service/dhcpv6-server/networks/my%20LAN', 'DHCPv6 server'],
])('redirects the old address %s to %s', async (from, to, title) => {
  renderApp(from)
  expect(await screen.findByRole('heading', { name: title })).toBeVisible()
  await waitFor(() => expect(address()).toBe(to))
})

it.each([
  ['/config-tree', '/config-tree/tree', 'Tree'],
  ['/config-tree/import', '/config-tree/import', 'Import'],
])('opens %s as %s', async (from, to, tab) => {
  renderApp(from)
  expect(await screen.findByRole('link', { name: tab, current: 'page' })).toBeVisible()
  await waitFor(() => expect(address()).toBe(to))
})

it('leads from a service back to the list of all services', async () => {
  renderApp('/service/ntp')
  expect(await screen.findByRole('heading', { level: 1, name: 'NTP' })).toBeVisible()
  await userEvent.setup().click(screen.getByRole('link', { name: 'All services' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Service' })).toBeVisible()
  expect(address()).toBe('/service')
})

it.each(['/nowhere', '/nat/nowhere', '//example.com'])('shows that %s does not exist', async (route) => {
  renderApp(route)
  expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible()
  expect(screen.getByRole('link', { name: 'Go to the dashboard' })).toHaveAttribute('href', '/')
})

describe('the page after signing in', () => {
  async function signIn(name = 'admin') {
    server.use(http.post('/api/auth/login', () => HttpResponse.json({ user: name })))
    const user = userEvent.setup()
    await user.type(await screen.findByLabelText('Username'), name)
    await user.type(screen.getByLabelText('Password'), 'pw')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByRole('complementary')
  }

  const expireSession = () =>
    act(() => useSessionStore.getState().handleUnauthorized(useSessionStore.getState().generation))

  it('is the requested one', async () => {
    useSessionStore.setState({ user: null, lastUser: null, status: 'anonymous' })
    renderApp('/nat/destination?a=1#b')
    await signIn()
    expect(address()).toBe('/nat/destination?a=1#b')
  })

  it('is the last one after the session expired', async () => {
    renderApp('/nat/destination')
    await screen.findByRole('complementary')
    expireSession()
    expect(await screen.findByRole('alert')).toHaveTextContent(/session expired/i)
    await signIn()
    expect(address()).toBe('/nat/destination')
  })

  it("is the dashboard for another user, without the previous user's data", async () => {
    const queryClient = createTestQueryClient()
    renderApp('/nat/destination', queryClient)
    await screen.findByRole('complementary')
    queryClient.setQueryDefaults(['private'], { gcTime: Infinity })
    queryClient.setQueryData(['private'], 'data')
    expireSession()
    await signIn('bob')
    expect(address()).toBe('/')
    expect(queryClient.getQueryData(['private'])).toBeUndefined()
  })

  it('is the dashboard after signing out', async () => {
    server.use(http.post('/api/auth/logout', () => HttpResponse.json({})))
    renderApp('/nat/destination')
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out' }))
    await signIn()
    expect(address()).toBe('/')
  })

  it('is the dashboard if the address points outside of the app', async () => {
    useSessionStore.setState({ user: null, lastUser: null, status: 'anonymous' })
    renderApp('//example.com/nat')
    await signIn()
    expect(address()).toBe('/')
  })
})
