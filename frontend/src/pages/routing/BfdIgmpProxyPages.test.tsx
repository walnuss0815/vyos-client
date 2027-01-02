import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import BfdPage from './BfdPage'
import IgmpProxyPage from './IgmpProxyPage'

const PROTOCOLS = {
  bfd: { profile: { fast: { interval: { receive: '100', transmit: '100' } } }, peer: { '192.0.2.2': { profile: 'fast' } } },
  static: { route: { '203.0.113.0/24': { 'next-hop': { '192.0.2.2': { bfd: { profile: 'fast' } } } } } },
  'igmp-proxy': { interface: { eth0: { role: 'upstream', 'alt-subnet': '198.51.100.0/24' }, eth1: {} } },
}
const INTERFACES = { ethernet: { eth0: {}, eth1: {}, eth2: {} } }

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const text = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const rowsOf = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent)

function load(protocols: object) {
  const data: Record<string, unknown> = { protocols, interfaces: INTERFACES }
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path ? (data[path] ?? null) : data })
    }),
  )
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(PROTOCOLS)
})

describe('BFD', () => {
  it('shows all sessions, also those without a peer', async () => {
    server.use(
      http.get('/api/protocols/bfd/sessions', () =>
        HttpResponse.json({
          sessions: [
            { peer: '192.0.2.2', state: 'up', stateFor: '3 days, 2 hours', detectionTime: 300, configured: true },
            { peer: '192.0.2.3', vrf: 'red', interface: 'eth1', state: 'down', stateFor: '5 seconds', reason: 'control detection time expired', configured: false },
            { peer: '192.0.2.4', state: 'new word', configured: false },
          ],
        }),
      ),
    )
    renderWithProviders(<BfdPage />)
    await screen.findByText('Up')
    expect(rowsOf('Live status')).toEqual([
      '192.0.2.2Up for 3 days, 2 hours300 mspeer below',
      '192.0.2.3Down for 5 seconds, the neighbor stopped answeringVRF red, eth1route or protocol',
      '192.0.2.4Unknown route or protocol',
    ])
    expect(within(screen.getByRole('region', { name: 'Live status' })).queryByRole('button', { name: /Edit|Delete/ })).toBeNull()
    await screen.findByRole('region', { name: 'Peers' })
    expect(rowsOf('Peers')).toEqual(['192.0.2.2fastdefault300 ms'])
  })

  it('asks before a used profile is deleted', async () => {
    renderWithProviders(<BfdPage />)
    await screen.findByRole('button', { name: 'Delete BFD profile fast' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete BFD profile fast' })).not.toHaveAttribute('aria-disabled'))
    await click('Delete BFD profile fast')
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Still used by Protocols: BFD peer 192.0.2.2 and Protocols: Static route 203.0.113.0/24.',
    )
    expect(queuedOps()).toEqual([])
  })

  it('asks before a used profile is shut down, and not for a peer', async () => {
    renderWithProviders(<BfdPage />)
    await screen.findByRole('button', { name: 'Disable BFD profile fast' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Disable BFD profile fast' })).not.toHaveAttribute('aria-disabled'))
    await click('Disable BFD profile fast')
    expect(screen.getByRole('dialog')).toHaveTextContent('Still used by Protocols: BFD peer 192.0.2.2')
    expect(queuedOps()).toEqual([])
    await click('Disable')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['protocols', 'bfd', 'profile', 'fast', 'shutdown'] }])

    // A peer has nothing that uses it, and Delete and its form do not warn either.
    await click('Disable BFD peer 192.0.2.2')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()[1]).toEqual({ op: 'set', path: ['protocols', 'bfd', 'peer', '192.0.2.2', 'shutdown'] })
  })

  it('warns in the form of a used profile when it is disabled there, too', async () => {
    renderWithProviders(<BfdPage />)
    await screen.findByRole('button', { name: 'Edit BFD profile fast' })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete BFD profile fast' })).not.toHaveAttribute('aria-disabled'))
    await click('Edit BFD profile fast')
    const dialog = within(screen.getByRole('dialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'More options' }))
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(dialog.getByRole('checkbox', { name: 'Disabled' }))
    expect(dialog.getByRole('alert')).toHaveTextContent(/Still used by Protocols: BFD peer 192\.0\.2\.2.*their sessions stay down/)
    await userEvent.click(dialog.getByRole('checkbox', { name: 'Disabled' }))
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('asks in general, and keeps the question open, if the configuration of the users cannot be loaded', async () => {
    let fail: () => void = () => {}
    let tries = 0
    server.use(
      http.get('/api/config/tree', async ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        if (path) return HttpResponse.json({ data: (({ protocols: PROTOCOLS, interfaces: INTERFACES }) as Record<string, unknown>)[path] ?? null })
        if (++tries > 1) await new Promise<void>((resolve) => (fail = resolve))
        return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
      }),
    )
    const { queryClient } = renderWithProviders(<BfdPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Disable BFD profile fast' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('It is not known what still uses this profile')
    const retry = queryClient.refetchQueries({ queryKey: ['config-tree'], exact: true })
    await waitFor(() => expect(tries).toBe(2))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fail()
    await act(() => retry)
    expect(screen.getByRole('dialog')).toHaveTextContent('It is not known what still uses this profile')
    await click('Cancel')
    await click('Delete BFD profile fast')
    expect(screen.getByRole('dialog')).toHaveTextContent('It is not known what still uses this profile')
    expect(queuedOps()).toEqual([])
  })

  it('adds a profile and a peer that uses it', async () => {
    renderWithProviders(<BfdPage />)
    await screen.findByRole('button', { name: 'Add profile' })
    await click('Add profile')
    await fill(text('Name'), 'slow')
    await fill(text('Send every (ms)'), '1000')
    expect(screen.getByText(/noticed after 3000 ms/)).toBeInTheDocument()
    await click('Queue changes')

    await click('Add peer')
    await fill(text('Address'), '2001:db8::2')
    await fill(choice('Profile'), 'none')
    await click('Queue changes')
    expect(choice('Profile')).toHaveAccessibleDescription('There is no profile none.')
    expect(choice('Own address')).toHaveAccessibleDescription('Enter an address of this router.')
    await fill(choice('Profile'), 'slow')
    expect(screen.getByText(/noticed after 3000 ms/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Other routers are in between' }))
    expect(screen.queryByRole('combobox', { name: 'On interface' })).not.toBeInTheDocument()
    await fill(choice('Own address'), '2001:db8::1')
    await click('Queue changes')
    const peer = ['protocols', 'bfd', 'peer', '2001:db8::2']
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['protocols', 'bfd', 'profile', 'slow', 'interval', 'transmit'], value: '1000' },
      { op: 'set', path: [...peer, 'profile'], value: 'slow' },
      { op: 'set', path: [...peer, 'source', 'address'], value: '2001:db8::1' },
      { op: 'set', path: [...peer, 'multihop'] },
    ])
  })
})

describe('IGMP proxy', () => {
  const status = (body: object) =>
    server.use(http.get('/api/protocols/igmp-proxy/status', () => HttpResponse.json(body)))
  const path = (...rest: string[]) => ['protocols', 'igmp-proxy', ...rest]

  it('shows what is watched', async () => {
    status({
      running: true,
      interfaces: [
        { name: 'eth0', packetsIn: 1482310, packetsOut: 0, bytesIn: '1.87 GB', bytesOut: '0 B' },
        { name: 'eth1', packetsIn: 0, packetsOut: 1, bytesIn: '0 B', bytesOut: '1.40 KB' },
      ],
      groups: [{ interface: 'eth0', address: '239.35.10.4' }, { interface: 'eth1', address: '239.9.9.9' }],
    })
    renderWithProviders(<IgmpProxyPage />)
    expect(await screen.findByText('239.35.10.4')).toBeInTheDocument()
    expect(rowsOf('Live status')).toEqual([
      'eth0Provider1.87 GB in 1,482,310 packetsnothing',
      'eth1nothing1.40 KB in 1 packet',
    ])
  })

  it('says if it has stopped', async () => {
    status({ running: false, interfaces: [], groups: [] })
    renderWithProviders(<IgmpProxyPage />)
    expect(await screen.findByText(/The IGMP proxy has stopped/)).toBeInTheDocument()
  })

  it('is switched on with one interface for each side', async () => {
    load({})
    renderWithProviders(<IgmpProxyPage />)
    await screen.findByRole('group', { name: 'IGMP proxy' })
    await click('Switch on IGMP proxy')
    expect(screen.getByText(/^If your firewall blocks by default, add rules that accept: the protocol igmp/)).toBeInTheDocument()
    const entry = (n: number) => within(screen.getByRole('group', { name: `interface ${n}` }))
    await fill(entry(1).getByRole('combobox', { name: 'Interface' }), 'eth0')
    await userEvent.selectOptions(entry(1).getByRole('combobox', { name: 'Side' }), '')
    await fill(entry(2).getByRole('combobox', { name: 'Interface' }), 'eth9')
    await click('Queue changes')
    expect(screen.getByText('One interface has to lead to the provider.')).toBeInTheDocument()
    expect(entry(2).getByRole('combobox', { name: 'Interface' })).toHaveAccessibleDescription('There is no interface eth9.')
    await userEvent.selectOptions(entry(1).getByRole('combobox', { name: 'Side' }), 'upstream')
    await fill(entry(1).getByRole('combobox', { name: 'Senders in other networks' }), '198.51.100.0/24')
    await fill(entry(2).getByRole('combobox', { name: 'Interface' }), 'eth1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('interface', 'eth0', 'role'), value: 'upstream' },
      { op: 'set', path: path('interface', 'eth0', 'alt-subnet'), value: '198.51.100.0/24', additive: true },
      { op: 'set', path: path('interface', 'eth1') },
    ])
    expect(screen.getByText('It starts with the next commit.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
  })

  it('knows that VyOS rejects it together with PIM', async () => {
    load({ ...PROTOCOLS, pim: { interface: { eth1: {} } } })
    renderWithProviders(<IgmpProxyPage />)
    expect(await screen.findByText(/VyOS runs only one of them. Pause/)).toBeInTheDocument()
    await click('Pause IGMP proxy')
    expect(screen.queryByText(/VyOS runs only one of them. Pause/)).not.toBeInTheDocument()
  })
})
