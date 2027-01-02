import { MantineProvider } from '@mantine/core'
import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { theme } from './lib/mantineTheme'
import { routes } from './routes'
import { usePendingChangesStore } from './store/pendingChanges'
import { useSessionStore } from './store/session'
import { useUnqueuedInputStore } from './store/unqueuedInput'
import { server } from './test/mocks/server'
import { createTestQueryClient, fill } from './test/testUtils'

const CONFIG = {
  system: { 'host-name': 'r1', 'domain-name': 'example.com' },
  container: { name: { web: { image: 'nginx:1' } } },
  service: { monitoring: { prometheus: { 'node-exporter': {}, 'frr-exporter': {} } } },
}

/** Opens the last of `addresses`, as if the others had been open before. */
function renderRoutes(...addresses: string[]) {
  const router = createMemoryRouter(routes, { initialEntries: addresses })
  render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MantineProvider theme={theme} env="test" withCssVariables={false} withGlobalClasses={false}>
        <RouterProvider router={router} />
      </MantineProvider>
    </QueryClientProvider>,
  )
  return { address: () => router.state.location.pathname, go: (to: number) => act(() => router.navigate(to)), router }
}

const domainName = () => screen.findByRole('textbox', { name: 'Domain name' })
const question = () => screen.queryByRole('dialog', { name: 'Discard your input?' })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const queueDrawer = () =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const openLogs = () => userEvent.click(screen.getByRole('link', { name: 'Logs' }))
const asksOnUnload = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))

beforeEach(() => {
  sessionStorage.clear()
  usePendingChangesStore.setState({ changes: [] })
  useUnqueuedInputStore.setState({ forms: [] })
  useSessionStore.setState({
    user: 'admin',
    lastUser: 'admin',
    status: 'authenticated',
    sessionExpired: false,
    signedOut: false,
  })
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: CONFIG[path as keyof typeof CONFIG] ?? null })
    }),
    http.get('/api/logs', () => HttpResponse.json({ lines: [], truncated: false })),
    http.get('/api/interfaces', () => HttpResponse.json({ interfaces: [] })),
  )
})

it('opens the first directory if the address of Files names none', async () => {
  server.use(
    http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '1.5', fileBrowserEnabled: true })),
    http.get('/api/files/roots', () => HttpResponse.json({ enabled: true, roots: ['/config', '/var/log'] })),
    http.get('/api/files', () => HttpResponse.json({ path: '/config', isDirectory: true, entries: [] })),
  )
  const { address } = renderRoutes('/files')
  expect(await screen.findByText('This directory is empty.')).toBeInTheDocument()
  expect(address()).toBe('/files/config')
})

describe('unqueued input', () => {
  it('is only discarded after a question', async () => {
    const { address } = renderRoutes('/system/general')
    await fill(await domainName(), 'example.net')
    expect(asksOnUnload()).toBe(true)

    await openLogs()
    expect(question()).toBeInTheDocument()
    await click('Keep editing')
    expect(question()).not.toBeInTheDocument()
    expect(await domainName()).toHaveValue('example.net')
    expect(address()).toBe('/system/general')

    await openLogs()
    await click('Discard')
    expect(await screen.findByRole('heading', { level: 1, name: 'Logs' })).toBeVisible()
    expect(question()).not.toBeInTheDocument()
    expect(address()).toBe('/logs')
    expect(asksOnUnload()).toBe(false)
  })

  it('is also kept by Back and Forward', async () => {
    const { address, go } = renderRoutes('/logs', '/system/general')
    await fill(await domainName(), 'example.net')

    await go(-1)
    await click('Keep editing')
    expect(address()).toBe('/system/general')
    await go(-1)
    await click('Discard')
    await waitFor(() => expect(address()).toBe('/logs'))
    // Until its code is loaded, the previous page stays open.
    await screen.findByRole('heading', { name: 'Logs' })

    await go(1)
    expect(await domainName()).toHaveValue('example.com')
    expect(address()).toBe('/system/general')
  })

  it('of several forms is one question', async () => {
    const { address } = renderRoutes('/service/monitoring')
    const ports = await screen.findAllByRole('textbox', { name: 'Port' })
    await fill(ports[0], '9101')
    await fill(ports[1], '9343')
    await openLogs()
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await click('Discard')
    await waitFor(() => expect(address()).toBe('/logs'))
    expect(question()).not.toBeInTheDocument()
  })

  it.each([
    ['Keep editing', 2],
    ['Discard', 0],
  ])('that the backend answers during the question is held until %s', async (choice, queued) => {
    let answer = () => {}
    const waiting = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.post('/api/pki/generate', async () => {
        await waiting
        return HttpResponse.json({ certificate: 'MIIB', privateKey: 'MIIE' })
      }),
    )
    const { address, go } = renderRoutes('/logs', '/pki/cas')
    await userEvent.click((await screen.findAllByRole('button', { name: 'Generate CA' }))[0])
    await fill(screen.getByRole('textbox', { name: 'Name' }), 'home')
    await fill(screen.getByRole('textbox', { name: 'Common name' }), 'Home CA')
    await queueDrawer()
    await go(-1)
    await waitFor(() => expect(question()).toBeInTheDocument())
    answer()
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(usePendingChangesStore.getState().changes).toHaveLength(0)
    await click(choice)
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(usePendingChangesStore.getState().changes).toHaveLength(queued)
    expect(address()).toBe(queued ? '/pki/cas' : '/logs')
  })

  it('in a drawer survives Escape on the question', async () => {
    const { address, go } = renderRoutes('/logs', '/system/general')
    await domainName()
    await userEvent.click(screen.getAllByRole('button', { name: 'Add host name' })[0])
    const drawer = within(screen.getByRole('dialog', { name: 'Add host name' }))
    await fill(drawer.getByRole('textbox', { name: 'Host name' }), 'nas')
    await go(-1)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Keep editing' })).toHaveFocus())
    await userEvent.keyboard('{Escape}')
    expect(question()).not.toBeInTheDocument()
    expect(drawer.getByRole('textbox', { name: 'Host name' })).toHaveValue('nas')
    expect(address()).toBe('/system/general')
  })
})

describe('no question', () => {
  it('without a change, or after taking it back', async () => {
    const { address } = renderRoutes('/system/general')
    await fill(await domainName(), 'example.net')
    await fill(await domainName(), 'example.com')
    await openLogs()
    await waitFor(() => expect(address()).toBe('/logs'))
    expect(question()).not.toBeInTheDocument()
  })

  it('right after queueing', async () => {
    const { address } = renderRoutes('/system/general')
    await fill(await domainName(), 'example.net')
    await click('Queue changes')
    await openLogs()
    await waitFor(() => expect(address()).toBe('/logs'))
    expect(question()).not.toBeInTheDocument()
    expect(usePendingChangesStore.getState().changes).toHaveLength(1)
  })

  it('when only the search part or the hash changes', async () => {
    const { router } = renderRoutes('/system/general')
    await fill(await domainName(), 'example.net')
    await act(() => router.navigate('/system/general?a=1#b'))
    expect(router.state.location.search).toBe('?a=1')
    expect(question()).not.toBeInTheDocument()
    expect(await domainName()).toHaveValue('example.net')
  })

  it('after deleting the entry of the page', async () => {
    const { address } = renderRoutes('/container/containers/web')
    await fill(await screen.findByRole('combobox', { name: 'Image' }), 'nginx:2')
    expect(asksOnUnload()).toBe(true)
    await click('Delete container web')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(address()).toBe('/container/containers'))
    expect(question()).not.toBeInTheDocument()
  })

  it('on signing out', async () => {
    const { address } = renderRoutes('/system/general')
    await fill(await domainName(), 'example.net')
    await click('Sign out')
    expect(await screen.findByLabelText('Username')).toBeVisible()
    expect(address()).toBe('/login')
    expect(question()).not.toBeInTheDocument()
    expect(asksOnUnload()).toBe(false)
  })

  it.each([false, true])('when the session expires, with the question open: %s', async (open) => {
    const { address } = renderRoutes('/system/general')
    await fill(await domainName(), 'example.net')
    if (open) await openLogs()
    act(() => useSessionStore.getState().handleUnauthorized(useSessionStore.getState().generation))
    expect(await screen.findByLabelText('Username')).toBeVisible()
    expect(address()).toBe('/login')
    expect(question()).not.toBeInTheDocument()

    server.use(http.post('/api/auth/login', () => HttpResponse.json({ user: 'admin' })))
    await userEvent.type(screen.getByLabelText('Username'), 'admin')
    await userEvent.type(screen.getByLabelText('Password'), 'pw')
    await click('Sign in')
    expect(await domainName()).toHaveValue('example.com')
    expect(address()).toBe('/system/general')
  })
})

it('opens a new routing table without asking about its form', async () => {
  const { address } = renderRoutes('/protocols/static')
  await userEvent.click(await screen.findByRole('button', { name: 'Add table' }))
  await fill(screen.getByRole('textbox', { name: 'Number' }), '110')
  await queueDrawer()
  await waitFor(() => expect(address()).toBe('/protocols/static/110'))
  expect(question()).not.toBeInTheDocument()
})

describe('the VRF of a page', () => {
  const vrfChoice = () => screen.findByRole('combobox', { name: 'VRF' })
  const search = (router: ReturnType<typeof renderRoutes>['router']) => router.state.location.search

  beforeEach(() => {
    const data = { name: { blue: { table: '100' }, red: { table: '200' } } }
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'vrf' ? data : null }),
      ),
    )
  })

  it('stays when another tab is opened', async () => {
    const { router, address } = renderRoutes('/protocols/live')
    await userEvent.selectOptions(await vrfChoice(), 'red')
    expect(search(router)).toBe('?vrf=red')
    await userEvent.click(screen.getByRole('link', { name: 'Static Routes' }))
    await waitFor(() => expect(address()).toBe('/protocols/static'))
    expect(search(router)).toBe('?vrf=red')
    expect(await vrfChoice()).toHaveValue('red')
    expect(screen.getByRole('link', { name: 'Static Routes' })).toHaveAttribute('aria-current', 'page')
    await userEvent.selectOptions(await vrfChoice(), '')
    expect(search(router)).toBe('')
  })

  it('is kept by BGP, from tab to tab', async () => {
    const { address, router } = renderRoutes('/protocols/static?vrf=red')
    await userEvent.click(await screen.findByRole('link', { name: 'BGP' }))
    await waitFor(() => expect(address()).toBe('/protocols/bgp/neighbors'))
    expect(search(router)).toBe('?vrf=red')
    expect(await vrfChoice()).toHaveValue('red')
    await userEvent.click(screen.getByRole('link', { name: 'Networks' }))
    await waitFor(() => expect(address()).toBe('/protocols/bgp/networks'))
    expect(search(router)).toBe('?vrf=red')
    expect(await vrfChoice()).toHaveValue('red')
  })

  it('asks before it changes while a form has input', async () => {
    const { router } = renderRoutes('/protocols/static')
    await fill(await screen.findByRole('combobox', { name: 'Route map' }), 'X')
    await userEvent.selectOptions(await vrfChoice(), 'red')
    expect(question()).toBeVisible()
    expect(search(router)).toBe('')
  })
})

it('redirects old addresses', async () => {
  const { address } = renderRoutes('/routes')
  await waitFor(() => expect(address()).toBe('/protocols/live'))
  expect(await screen.findByRole('link', { name: 'Live Routes', current: 'page' })).toBeVisible()
})

it('shows the own message for an error, not that of the router', async () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
  server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: { not: 'a text' }, version: '1' })))
  renderRoutes('/logs')
  expect(await screen.findByText('Something went wrong')).toBeVisible()
  consoleError.mockRestore()
})
