import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import BondingPage from './BondingPage'

const INTERFACES = {
  ethernet: { eth1: {}, eth2: {}, eth3: {} },
  bonding: {
    bond0: {
      member: { interface: ['eth1', 'eth2'] },
      mode: 'active-backup',
      primary: 'eth1',
      address: '192.0.2.1/24',
      vif: { '20': {} },
    },
  },
}
const path = (name: string, ...rest: string[]) => ['interfaces', 'bonding', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const loadLive = (name: string, address: string) =>
  server.use(
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        interfaces: [
          {
            name,
            mtu: 1500,
            operState: 'up',
            adminState: 'up',
            addresses: [{ family: 'inet', address, prefixLen: 24, scope: 'global' }],
          },
        ],
      }),
    ),
  )

/** Interfaces on the router, which are up. */
const loadInterfaces = (...interfaces: ({ name: string } & Record<string, unknown>)[]) =>
  server.use(
    http.get('/api/interfaces', () =>
      HttpResponse.json({
        interfaces: interfaces.map((iface) => ({
          mtu: 1500,
          operState: 'up',
          adminState: 'up',
          addresses: [],
          ...iface,
        })),
      }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'interfaces' ? INTERFACES : {} }),
    ),
  )
})

async function open(button: string) {
  renderWithProviders(<BondingPage />)
  const target = await screen.findByRole('button', { name: button })
  await waitFor(() => expect(target).not.toHaveAttribute('aria-disabled', 'true'))
  await userEvent.click(target)
}

describe('BondingPage', () => {
  it('lists the bonds with their options and VLANs', async () => {
    renderWithProviders(<BondingPage />)
    const card = within(await screen.findByRole('group', { name: 'bond bond0' }))
    expect(card.getByText('192.0.2.1/24 · members eth1, eth2 · active-backup · primary eth1')).toBeInTheDocument()
    expect(card.getByRole('cell', { name: '20' })).toBeInTheDocument()
  })

  it('shows the state of the bond and its members', async () => {
    const port = (state: string, overrides = {}) => ({
      bondPort: { bond: 'bond0', state, link: 'up', failures: 0, ...overrides },
    })
    loadInterfaces(
      { name: 'bond0', bond: { mode: '802.3ad' } },
      { name: 'eth10', ...port('backup', { partner: 'none' }) },
      { name: 'eth2', ...port('active', { partner: 'ready', failures: 3 }) },
      { name: 'eth3', ...port('active', { bond: 'bond1' }) },
    )
    renderWithProviders(<BondingPage />)
    const card = await screen.findByRole('group', { name: 'bond bond0' })
    expect(await within(card).findByText('Partly working')).toBeInTheDocument()
    expect(card).toHaveTextContent(/eth2Activefailed 3 times\s*eth10No partner/)
    expect(card).not.toHaveTextContent('eth3')
  })

  it('says if the live state can not be loaded, and nothing about the bond', async () => {
    server.use(http.get('/api/interfaces', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<BondingPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the live state of the interfaces.')
    const card = within(screen.getByRole('group', { name: 'bond bond0' }))
    expect(card.queryByText(/working|down|unknown/i)).not.toBeInTheDocument()
  })

  it('adds a bond with everything in one go and suggests its name', async () => {
    await open('Add bond')
    await waitFor(() => expect(field('Name')).toHaveFocus())
    expect(field('Name')).toHaveValue('bond1')
    await userEvent.type(choice('Members'), 'eth3{Enter}')
    await userEvent.selectOptions(choice('Mode'), 'xor-hash')
    await userEvent.type(choice('Addresses'), 'dhcp{Enter}')
    await click('Queue changes')

    expect(queuedOps()).toEqual([
      { op: 'set', path: path('bond1', 'address'), value: 'dhcp', additive: true },
      { op: 'set', path: path('bond1', 'member', 'interface'), value: 'eth3', additive: true },
      { op: 'set', path: path('bond1', 'mode'), value: 'xor-hash' },
    ])
    expect(screen.getByRole('group', { name: 'bond bond1' })).toHaveTextContent('New')
  })

  it.each([
    ['', 'Enter a name.'],
    ['bond0', 'bond0 already exists. Enter another one.'],
    ['uplink', 'Use "bond" and a number, like bond0.'],
  ])('rejects the name "%s" and asks for a member', async (name, error) => {
    await open('Add bond')
    await userEvent.clear(field('Name'))
    if (name) await fill(field('Name'), name)
    await click('Queue changes')
    expect(screen.getByText(error)).toBeInTheDocument()
    expect(screen.getByText('Add at least one member.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('changes members and needs another primary one then', async () => {
    await open('Edit bond bond0')
    await click('Remove eth1')
    await click('Queue changes')
    expect(screen.getByText('eth1 is not a member.')).toBeInTheDocument()

    await userEvent.selectOptions(choice('Primary member'), 'eth2')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('bond0', 'member', 'interface'), value: 'eth1' },
      { op: 'set', path: path('bond0', 'primary'), value: 'eth2' },
    ])
  })

  it('deletes a bond', async () => {
    await open('Delete bond bond0')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('bond0') }])
  })

  it('waits with the deletion until it knows what uses the bond', async () => {
    let answer = () => {}
    const waits = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.get('/api/config/tree', async ({ request }) => {
        if (new URL(request.url).searchParams.has('path')) return HttpResponse.json({ data: INTERFACES })
        await waits
        return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
      }),
    )
    renderWithProviders(<BondingPage />)
    const buttons = [
      await screen.findByRole('button', { name: 'Delete bond bond0' }),
      screen.getByRole('button', { name: 'Delete VLAN 20 of bond0' }),
    ]
    for (const button of buttons) expect(button).toHaveAttribute('aria-disabled', 'true')
    // It must not stay blocked if that fails.
    answer()
    for (const button of buttons) await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'))
  })

  // jsdom's address is localhost.
  it.each(['bond0', 'bond0.20'])('asks before the deletion if the browser uses %s', async (name) => {
    loadLive(name, 'localhost')
    renderWithProviders(<BondingPage />)
    const button = await screen.findByRole('button', { name: 'Delete bond bond0' })
    await waitFor(async () => {
      await userEvent.click(button)
      expect(screen.getByRole('dialog')).toHaveTextContent(`through ${name}`)
    })
  })

  it('checks the members with ARP, and says what stops that', async () => {
    await open('Edit bond bond0')
    expect(screen.queryByRole('button', { name: 'Other LACP options' })).not.toBeInTheDocument()
    await click('Check of the members')
    await fill(field('Ask with ARP every (ms)'), '500')
    await fill(choice('Addresses to ask'), '192.0.2.7')
    expect(screen.getByRole('alert')).toHaveTextContent(/set the check of the link to 0/i)
    await fill(field('Check the link every (ms)'), '20')
    expect(screen.getByText('Enter 0, or a number from 50 to 1000.')).toBeInTheDocument()
    await fill(field('Check the link every (ms)'), '0')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('bond0', 'mii-mon-interval'), value: '0' },
      { op: 'set', path: path('bond0', 'arp-monitor', 'interval'), value: '500' },
      { op: 'set', path: path('bond0', 'arp-monitor', 'target'), value: '192.0.2.7', additive: true },
    ])
  })

  it('rejects ARP and a system MAC address in modes without them', async () => {
    await open('Edit bond bond0')
    await click('Check of the members')
    await fill(field('Ask with ARP every (ms)'), '500')
    await userEvent.selectOptions(choice('Mode'), '')
    expect(screen.getByText(/not possible with 802.3ad/i)).toBeInTheDocument()
    await click('Other LACP options')
    await fill(field('System MAC'), '02:00:00:00:00:01')
    await userEvent.selectOptions(choice('Mode'), 'xor-hash')
    expect(screen.getByText('Only possible with the mode 802.3ad.')).toBeInTheDocument()
  })
})
