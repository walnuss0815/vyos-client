import { MantineProvider } from '@mantine/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { invalidateConfigQueries } from './lib/invalidateConfigQueries'
import { theme } from './lib/mantineTheme'
import { get } from './lib/queuedRows'
import { routes } from './routes'
import { usePendingChangesStore } from './store/pendingChanges'
import { useSessionStore } from './store/session'
import { server } from './test/mocks/server'
import { createTestQueryClient, fill, routerHas } from './test/testUtils'

// A router with the early VPP, which has its options in other places.
const OLDER = [
  'service ssh',
  'service dhcp-server shared-network-name *',
  'protocols rip',
  'system task-scheduler',
  'vpp settings interface *',
  'vpp nat cgnat',
  'vpn ipsec ike-group *',
]
const CONFIG = { service: { ssh: {} }, vpp: { settings: { interface: { eth1: { description: 'Uplink' } } } } }

function open(address: string) {
  const router = createMemoryRouter(routes, { initialEntries: [address] })
  const queryClient = createTestQueryClient()
  render(
    <QueryClientProvider client={queryClient}>
      <MantineProvider theme={theme} env="test" withCssVariables={false} withGlobalClasses={false}>
        <RouterProvider router={router} />
      </MantineProvider>
    </QueryClientProvider>,
  )
  return { queryClient, address: () => router.state.location.pathname + router.state.location.hash }
}

const link = (name: string) => screen.queryByRole('link', { name })
const heading = (name: string) => screen.findByRole('heading', { level: 1, name })
const notFound = () => heading('Page not found')

async function search(query: string) {
  await userEvent.keyboard('{Control>}k{/Control}')
  await fill(await screen.findByRole('combobox', { name: 'Search' }), query)
}
const results = () =>
  within(screen.getByRole('dialog', { name: 'Search' })).queryAllByRole('option').map((option) => option.textContent)

/** Answers with this list of options when it is called. */
function answerLater(options: object | null) {
  let answer = () => {}
  const waiting = new Promise<void>((resolve) => (answer = resolve))
  server.use(
    http.get('/api/config/options', async () => {
      await waiting
      return HttpResponse.json({ version: '1.5-rolling', options })
    }),
  )
  return () => act(async () => answer())
}

beforeEach(() => {
  sessionStorage.clear()
  usePendingChangesStore.setState({ changes: [] })
  useSessionStore.setState({ user: 'admin', lastUser: 'admin', status: 'authenticated', signedOut: false })
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (get(CONFIG, path.split('/')) ?? {}) : CONFIG })
    }),
  )
})

describe('a page whose option the router lacks', () => {
  beforeEach(() => routerHas(OLDER))

  it.each([
    '/service/stunnel',
    '/service/suricata/',
    '/service/dhcp-server/classes',
    '/service/dhcp-server/classes?vrf=red',
    '/protocols/traffic-engineering',
    '/protocols/more/traffic-engineering',
    '/system/vpp',
    '/system/vpp/overview',
    '/system/vpp/interfaces/bonding',
    '/System/VPP/acls',
  ])('is not found at %s', async (address) => {
    open(address)
    expect(await notFound()).toBeVisible()
    expect(document.title).toMatch(/^Page not found/)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
  })

  it('is missing in the lists and tabs of its area', async () => {
    open('/service')
    expect(await screen.findByRole('link', { name: 'SSH' })).toBeVisible()
    expect(link('Stunnel')).not.toBeInTheDocument()
    expect(link('Suricata')).not.toBeInTheDocument()
    await userEvent.click(link('DHCP server')!)
    expect(await screen.findByRole('link', { name: 'DNS Updates' })).toBeVisible()
    expect(link('Client Classes')).not.toBeInTheDocument()
  })

  it.each([
    ['/protocols', 'RIP', 'Traffic Engineering'],
    ['/system', 'Scheduled Tasks', 'VPP Dataplane'],
  ])('is missing in %s', async (address, present, absent) => {
    open(address)
    expect(await screen.findByRole('link', { name: present })).toBeVisible()
    expect(link(absent)).not.toBeInTheDocument()
  })

  it('is missing in the search, with the words for options that the router lacks', async () => {
    open('/logs')
    await heading('Logs')
    await search('stunnel')
    expect(await screen.findByText('Nothing found for "stunnel".')).toBeInTheDocument()
    for (const query of ['snort', 'post-quantum', 'dos flood', 'watchdog', 'vpp cross-connect']) {
      await fill(screen.getByRole('combobox', { name: 'Search' }), query)
      expect(results()).toEqual([])
    }
    await fill(screen.getByRole('combobox', { name: 'Search' }), 'pre-shared key')
    expect(results()).toEqual(['VPN › IPsec Crypto Groups'])
  })

  it('does not hide what is configured: the search opens it in the Config Tree', async () => {
    const { address } = open('/logs')
    await heading('Logs')
    await search('uplink')
    await userEvent.click(await screen.findByRole('option', { name: /Network card eth1/ }))
    await waitFor(() => expect(address()).toMatch(/^\/config-tree\/tree#.*eth1/))
  })
})

it.each(['/system/upgrades', '/files', '/files/config'])('has no page at %s if this is switched off', async (address) => {
  server.use(
    http.get('/api/system/info', () =>
      HttpResponse.json({ hostname: 'r1', version: '1.5', selfUpgradeEnabled: false, fileBrowserEnabled: false }),
    ),
  )
  open(address)
  expect(await notFound()).toBeVisible()
  expect(link('General')).not.toBeInTheDocument()
})

describe('without a list of options', () => {
  it('has every page', async () => {
    routerHas(null)
    open('/service')
    expect(await screen.findByRole('link', { name: 'Stunnel' })).toBeVisible()
    await search('post-quantum')
    expect(results()).toEqual(['VPN › IPsec Crypto Groups'])
    await fill(screen.getByRole('combobox', { name: 'Search' }), 'vpp nat44')
    expect(results()).toEqual(['VPP dataplane › NAT44'])
  })

  it('opens the page at its address', async () => {
    routerHas(null)
    open('/system/vpp/overview')
    expect(await heading('VPP dataplane')).toBeVisible()
    expect(await screen.findByRole('form', { name: 'VPP dataplane settings' })).toBeVisible()
  })
})

describe('while the options are loading', () => {
  it('shows neither the page nor that it is missing', async () => {
    const answer = answerLater({ service: { ssh: {} } })
    open('/service/stunnel')
    expect(await screen.findByRole('complementary')).toBeInTheDocument()
    await delay(50)
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument()
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('status', { name: 'Loading' }))
    await answer()
    expect(await notFound()).toBeVisible()
  })

  it('does not show a page or a tab that disappears again', async () => {
    const answer = answerLater({ service: { ssh: {}, 'dhcp-server': {} } })
    open('/service/dhcp-server/networks')
    expect(await screen.findByRole('link', { name: 'Leases' })).toBeVisible()
    expect(link('Client Classes')).not.toBeInTheDocument()
    await search('suricata')
    await delay(50)
    expect(results()).toEqual([])
    await fill(screen.getByRole('combobox', { name: 'Search' }), 'post-quantum')
    expect(results()).toEqual([])
    await answer()
    await delay(50)
    expect(results()).toEqual([])
  })

  it('adds the tab once the router is known to have it', async () => {
    const answer = answerLater({ service: { 'dhcp-server': { 'client-class': { '*': {} } } } })
    open('/service/dhcp-server/networks')
    await screen.findByRole('link', { name: 'Leases' })
    await answer()
    expect(await screen.findByRole('link', { name: 'Client Classes' })).toBeVisible()
  })

  it('keeps an open page after an update of the router until the new list is there', async () => {
    let version = '2026.11'
    let answer = () => {}
    const waiting = new Promise<void>((resolve) => (answer = resolve))
    const stunnel = { service: { stunnel: {} } }
    server.use(
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version })),
      http.get('/api/config/options', async () => {
        const known = version
        if (known !== '2026.11') await waiting
        return HttpResponse.json({ version: known, options: stunnel })
      }),
    )
    const { queryClient } = open('/service/stunnel')
    const title = await heading('Stunnel')
    version = '2026.12'
    act(() => invalidateConfigQueries(queryClient))
    await waitFor(() => expect(queryClient.getQueryData<{ version: string }>(['system-info'])?.version).toBe('2026.12'))
    expect(title).toBeInTheDocument()
    await act(async () => answer())
    await delay(50)
    expect(title).toBeInTheDocument()
    expect(within(screen.getByRole('main')).queryByText('Page not found')).not.toBeInTheDocument()
  })
})
