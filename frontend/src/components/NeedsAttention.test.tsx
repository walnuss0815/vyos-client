import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { invalidateConfigQueries } from '../lib/invalidateConfigQueries'
import { useHintsStore } from '../store/hints'
import { useRefreshSettingsStore } from '../store/refreshSettings'
import { server } from '../test/mocks/server'
import { renderWithProviders } from '../test/testUtils'
import NeedsAttention from './NeedsAttention'

const failure = () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })

let requested: string[]

/** The configuration by area, such as `container`. */
const mockConfig = (config: Record<string, object>) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: config[new URL(request.url).searchParams.get('path') ?? ''] ?? null }),
    ),
  )
const mockContainers = (...names: string[]) =>
  server.use(
    http.get('/api/container/states', () =>
      HttpResponse.json({ containers: names.map((name) => ({ name, state: 'running', exitCode: 0, restarts: 0 })) }),
    ),
  )
const containers = (...names: string[]) => ({ container: { name: Object.fromEntries(names.map((name) => [name, { image: 'x' }])) } })

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  useHintsStore.getState().clear()
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 15 })
  requested = []
  server.events.on('request:start', ({ request }) => void requested.push(new URL(request.url).pathname))
})
afterEach(() => {
  server.events.removeAllListeners()
  vi.useRealTimers()
  useRefreshSettingsStore.setState({ enabled: true, intervalSeconds: 30 })
})

const wait = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000))
const hints = () => screen.queryAllByRole('listitem').map((item) => item.textContent)

it('asks only for what is configured, and says nothing if nothing is wrong', async () => {
  mockConfig({
    container: { name: { off: { image: 'x', disable: {} } } },
    protocols: { ospf: {} },
    vpn: { ipsec: { 'site-to-site': { peer: { old: { disable: {}, tunnel: { '1': {} } } } } } },
  })
  renderWithProviders(<NeedsAttention />)
  await wait(20)
  expect(requested).toContain('/api/protocols/ospf/neighbors')
  for (const path of ['container/states', 'vpn/ipsec/tunnels', 'protocols/bgp/neighbors', 'protocols/ospfv3/neighbors', 'system/disks']) {
    expect(requested).not.toContain(`/api/${path}`)
  }
  expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  expect(document.body).not.toHaveTextContent(/\w/)
})

it('shows a problem once two answers have it, until it is gone, and announces it once', async () => {
  mockConfig(containers('web', 'db'))
  mockContainers('db')
  renderWithProviders(<NeedsAttention />)
  await wait(5)
  expect(requested).toContain('/api/container/states')
  expect(hints()).toEqual([])

  await wait(15)
  const section = within(await screen.findByRole('region', { name: 'Needs attention' }))
  expect(section.getByRole('link', { name: 'Container web is not running' })).toHaveAttribute('href', '/container/containers/web')
  const status = screen.getByRole('status')
  expect(status).toHaveTextContent('Needs attention: Container web is not running')
  const announced = status.firstChild
  await wait(15)
  expect(status.firstChild).toBe(announced)

  mockContainers('web', 'db')
  await wait(16)
  expect(hints()).toEqual([])
  expect(screen.queryByRole('heading')).not.toBeInTheDocument()
})

it('does not flicker after a commit', async () => {
  mockConfig(containers('web'))
  const { queryClient } = renderWithProviders(<NeedsAttention />)
  await wait(20)
  expect(hints()).toEqual(['Container web is not running'])

  // The new container is still starting when the first answer comes.
  let release = () => {}
  server.use(
    http.get('/api/container/states', async () => {
      await new Promise<void>((resolve) => (release = resolve))
      return HttpResponse.json({ containers: [] })
    }, { once: true }),
  )
  mockConfig(containers('web', 'new'))
  const before = requested.length
  act(() => invalidateConfigQueries(queryClient))
  await waitFor(() => expect(requested.slice(before)).toContain('/api/container/states'))
  await wait(1)
  expect(hints()).toEqual(['Container web is not running'])
  release()
  await wait(1)
  expect(hints()).toEqual(['Container web is not running'])
  mockContainers('new')
  await wait(16)
  expect(hints()).toEqual(['Container web is not running'])
})

it('says which states could not be checked instead of showing old hints', async () => {
  mockConfig({ ...containers('web'), protocols: { bgp: { 'system-as': '64500' } } })
  renderWithProviders(<NeedsAttention />)
  await wait(20)
  expect(hints()).toHaveLength(1)
  server.use(
    http.get('/api/container/states', failure),
    http.get('/api/protocols/bgp/neighbors', () => HttpResponse.json({ error: 'not configured' }, { status: 404 })),
  )
  await wait(16)
  expect(hints()).toEqual([])
  expect(screen.getByText('Some states could not be checked: containers.')).toBeInTheDocument()
})

it('keeps the hints while another page is open', async () => {
  mockConfig(containers('web'))
  const { unmount } = renderWithProviders(<NeedsAttention />)
  await wait(20)
  expect(hints()).toHaveLength(1)
  unmount()
  renderWithProviders(<NeedsAttention />)
  expect(hints()).toEqual([])
  await wait(1)
  expect(hints()).toHaveLength(1)
})

it('shows interfaces with new errors, and disks only after a check', async () => {
  const eth0 = { name: 'eth0', mtu: 1500, operState: 'up', adminState: 'up', addresses: [], rxErrors: 5, txErrors: 0 }
  server.use(http.get('/api/interfaces', () => HttpResponse.json({ interfaces: [eth0] })))
  mockConfig({})
  const { queryClient } = renderWithProviders(<NeedsAttention />)
  act(() => useHintsStore.getState().recordErrors([eth0]))
  await wait(1)
  expect(hints()).toEqual([])
  act(() => useHintsStore.getState().recordErrors([{ ...eth0, rxErrors: 6 }]))
  act(() => queryClient.setQueryData(['disks'], { disks: [{ name: 'sda', checkFailed: false, health: 'failed' }] }))
  await wait(1)
  expect(hints()).toEqual(['Disk sda is failing', 'eth0 has new errors'])
})

it('shows eight hints and the others on request', async () => {
  mockConfig(containers(...Array.from({ length: 11 }, (_, i) => `c${i}`)))
  renderWithProviders(<NeedsAttention />)
  await wait(20)
  expect(hints()).toHaveLength(8)
  await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'and 3 more' }))
  expect(hints()).toHaveLength(11)
  expect(hints().at(-1)).toBe('Container c10 is not running')
  expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveAttribute('aria-expanded', 'true')
})
