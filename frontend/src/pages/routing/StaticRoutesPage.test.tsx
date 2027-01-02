import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { loadClient } from '../../test/client'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import StaticRoutesPage from './StaticRoutesPage'

const PROTOCOLS = {
  bfd: { profile: { fast: {} } },
  static: {
    route: {
      '0.0.0.0/0': { 'next-hop': { '203.0.113.1': {} } },
      '10.10.0.0/16': {
        'next-hop': { '192.0.2.1': { distance: '10' }, '192.0.2.2': { disable: {}, bfd: {} } },
        reject: { distance: '250', tag: '7' },
      },
      '10.9.0.0/16': { 'dhcp-interface': 'eth0', interface: { wg0: {} }, description: 'Branch office' },
    },
    route6: { '2001:db8::/32': { blackhole: {} } },
    table: { '100': { description: 'VPN', route: { '0.0.0.0/0': { interface: { wg0: {} } } } }, '20': {} },
  },
}
const POLICY = { 'route-map': { SOURCE: {} }, route: { LAN: { rule: { '10': { set: { table: '100' } } } } } }
const path = (destination: string, ...rest: string[]) => ['protocols', 'static', 'route', destination, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
// The page has a form of its own below the drawer.
const click = (name: string) => {
  const dialog = name === 'Queue changes' && screen.queryByRole('dialog')
  // An empty list has its add button twice.
  return userEvent.click(within(dialog || document.body).getAllByRole('button', { name })[0])
}
const entry = (name: string) => within(screen.getByRole('group', { name }))
const section = (name: string) => within(screen.getByRole('region', { name }))
const cells = (name: string) =>
  section(name)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({
        data:
          { protocols: PROTOCOLS, policy: POLICY, vrf: { name: { red: { table: '160' } } } }[
            new URL(request.url).searchParams.get('path') ?? ''
          ] ?? {},
      }),
    ),
  )
})

async function openForm(button: string) {
  renderWithProviders(<StaticRoutesPage />)
  await userEvent.click((await screen.findAllByRole('button', { name: button }))[0])
  await screen.findByRole('dialog')
}

describe('StaticRoutesPage', () => {
  it('lists the routes of both families with all their paths', async () => {
    renderWithProviders(<StaticRoutesPage />)
    await screen.findByText('0.0.0.0/0')
    expect(cells('IPv4 routes')).toEqual([
      ['0.0.0.0/0Default route', '203.0.113.1', ''],
      ['10.9.0.0/16', 'wg0DHCP gateway on eth0', 'Branch office'],
      ['10.10.0.0/16', '192.0.2.1 distance 10192.0.2.2 with BFD (disabled)reject distance 250 tag 7', ''],
    ])
    expect(cells('IPv6 routes')).toEqual([['2001:db8::/32', 'blackhole', '']])
  })

  it('adds a route with several paths in one go', async () => {
    await openForm('Add IPv4 route')
    await waitFor(() => expect(field('Destination')).toHaveFocus())
    await fill(field('Destination'), '198.51.100.0/24')
    await click('Add next hop')
    await fill(entry('next hop 1').getByRole('textbox', { name: 'Address' }), '192.0.2.1')
    await click('Add next hop')
    await fill(entry('next hop 2').getByRole('textbox', { name: 'Address' }), '192.0.2.2')
    await fill(entry('next hop 2').getByRole('textbox', { name: 'Distance' }), '10')
    await click('Queue changes')
    const base = path('198.51.100.0/24', 'next-hop')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...base, '192.0.2.1'] },
      { op: 'set', path: [...base, '192.0.2.2', 'distance'], value: '10' },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({
      kind: 'new',
      text: 'static route 198.51.100.0/24',
    })
    expect(cells('IPv4 routes')).toContainEqual(['198.51.100.0/24New', '192.0.2.1192.0.2.2 distance 10', ''])
  })

  it('changes the distance and disables a path, which the list shows at once', async () => {
    await openForm('Edit static route 10.10.0.0/16')
    const first = entry('next hop 1')
    expect(first.getByRole('textbox', { name: 'Address' })).toHaveAttribute('readonly')
    await fill(first.getByRole('textbox', { name: 'Distance' }), '20')
    await userEvent.click(first.getByRole('checkbox', { name: 'Disabled' }))
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('10.10.0.0/16', 'next-hop', '192.0.2.1', 'distance'), value: '20' },
      { op: 'set', path: path('10.10.0.0/16', 'next-hop', '192.0.2.1', 'disable') },
    ])
    expect(cells('IPv4 routes')[2]).toEqual([
      '10.10.0.0/16Changed',
      '192.0.2.1 distance 20 (disabled)192.0.2.2 with BFD (disabled)reject distance 250 tag 7',
      '',
    ])
  })

  it('sends a route into a VRF and watches its next hop', async () => {
    await openForm('Edit static route 0.0.0.0/0')
    const hop = entry('next hop 1')
    await fill(hop.getByRole('combobox', { name: 'On interface' }), 'eth0')
    await userEvent.click(hop.getByRole('button', { name: 'More options' }))
    await fill(hop.getByRole('combobox', { name: 'Through VRF' }), 'blue')
    expect(hop.getByText('There is no VRF blue.')).toBeInTheDocument()
    await fill(hop.getByRole('combobox', { name: 'Through VRF' }), 'red')
    await userEvent.click(hop.getByRole('checkbox', { name: 'Watch the next hop with BFD' }))
    await fill(hop.getByRole('combobox', { name: 'BFD profile' }), 'fast')
    await click('Queue changes')
    const base = path('0.0.0.0/0', 'next-hop', '203.0.113.1')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...base, 'vrf'], value: 'red' },
      { op: 'set', path: [...base, 'interface'], value: 'eth0' },
      { op: 'set', path: [...base, 'bfd'] },
      { op: 'set', path: [...base, 'bfd', 'profile'], value: 'fast' },
    ])
    expect(cells('IPv4 routes')[0][1]).toBe('203.0.113.1 on eth0 in VRF red with BFD')
  })

  it('takes any route map and VRF while their lists are loading', async () => {
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        new URL(request.url).searchParams.get('path') === 'protocols'
          ? HttpResponse.json({ data: PROTOCOLS })
          : delay('infinite'),
      ),
    )
    renderWithProviders(<StaticRoutesPage />)
    await fill(await screen.findByRole('combobox', { name: 'Route map' }), 'SOURCE')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['protocols', 'static', 'route-map'], value: 'SOURCE' }])

    await click('Edit static route 0.0.0.0/0')
    const hop = entry('next hop 1')
    await userEvent.click(hop.getByRole('button', { name: 'More options' }))
    await fill(hop.getByRole('combobox', { name: 'Through VRF' }), 'red')
    // Nor does it say that a profile is missing.
    await userEvent.click(hop.getByRole('checkbox', { name: /BFD/ }))
    await click('Queue changes')
    expect(queuedOps()).toContainEqual({ op: 'set', path: path('0.0.0.0/0', 'next-hop', '203.0.113.1', 'vrf'), value: 'red' })
  })

  it('sets a route map for all static routes', async () => {
    renderWithProviders(<StaticRoutesPage />)
    const map = await screen.findByRole('combobox', { name: 'Route map' })
    await fill(map, 'NONE')
    expect(await screen.findByText('There is no route map NONE.')).toBeInTheDocument()
    await fill(map, 'SOURCE')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['protocols', 'static', 'route-map'], value: 'SOURCE' }])
  })

  it('switches from reject to blackhole and keeps the options', async () => {
    await openForm('Edit static route 10.10.0.0/16')
    expect(choice('Drop')).toHaveValue('reject')
    await userEvent.selectOptions(choice('Drop'), 'blackhole')
    expect(field('Tag')).toHaveValue('7')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('10.10.0.0/16', 'blackhole') },
      { op: 'set', path: path('10.10.0.0/16', 'blackhole', 'distance'), value: '250' },
      { op: 'set', path: path('10.10.0.0/16', 'blackhole', 'tag'), value: '7' },
      { op: 'delete', path: path('10.10.0.0/16', 'reject') },
    ])
  })

  it('checks the input', async () => {
    await openForm('Add IPv4 route')
    await click('Queue changes')
    expect(screen.getByText('Enter a destination.')).toBeInTheDocument()
    expect(screen.getByText('Add at least one path, here or below.')).toBeInTheDocument()

    await fill(field('Destination'), '10.9.0.0/16')
    expect(screen.getByText('10.9.0.0/16 already exists. Enter another one.')).toBeInTheDocument()
    await fill(field('Destination'), '10.9.0.1/16')
    expect(screen.getByText('Use 10.9.0.0/16 for the whole network.')).toBeInTheDocument()

    await click('Add next hop')
    expect(screen.getByText('Fill this in, or remove the entry.')).toBeInTheDocument()
    await fill(field('Address'), '2001:db8::1')
    expect(screen.getByText('Enter an IPv4 address.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('offers a DHCP gateway only for IPv4, like VyOS', async () => {
    await openForm('Add IPv6 route')
    expect(screen.queryByRole('combobox', { name: 'Gateway from DHCP on' })).not.toBeInTheDocument()
  })

  it('warns about changes to the default route', async () => {
    await openForm('Add IPv4 route')
    expect(screen.queryByText(/this is the default route/i)).not.toBeInTheDocument()
    await fill(field('Destination'), '0.0.0.0/0')
    expect(screen.getByText(/this is the default route/i)).toBeInTheDocument()
  })

  it('asks before it deletes the default route, but not another one', async () => {
    renderWithProviders(<StaticRoutesPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete static route 10.9.0.0/16' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('10.9.0.0/16') }])

    await click('Delete static route 0.0.0.0/0')
    const dialog = within(await screen.findByRole('dialog'))
    expect(dialog.getByText(/lose its internet access/)).toBeInTheDocument()
    expect(queuedOps()).toHaveLength(1)
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    expect(queuedOps()[1]).toEqual({ op: 'delete', path: path('0.0.0.0/0') })
  })

  it('warns about the route to the own device, but not about the same one in another table', async () => {
    server.use(
      http.get('/api/access-addresses', () =>
        HttpResponse.json({ client: '10.9.0.7', clientRoute: '10.9.0.0/16', clientInterface: 'eth0', clientGateways: [], gateways: [], incomplete: false }),
      ),
    )
    await openForm('Edit static route 10.9.0.0/16')
    expect(await screen.findByText(/leads to your own device \(10\.9\.0\.7\)/)).toBeInTheDocument()
    await click('Cancel')
    await click('Delete static route 10.9.0.0/16')
    expect(await screen.findByText(/reaches your own device \(10\.9\.0\.7\)/)).toBeInTheDocument()
    await click('Cancel')
    await click('Delete static route 10.10.0.0/16')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('10.10.0.0/16') }])
  })

  it('asks in general if the addresses of the own device could not be loaded', async () => {
    server.use(http.get('/api/access-addresses', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    await openForm('Edit static route 10.10.0.0/16')
    expect(await screen.findByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
    await click('Cancel')
    await click('Delete static route 10.10.0.0/16')
    expect(await screen.findByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('asks in general about the route to the own device if the router has VRFs, where it can be too', async () => {
    loadClient('10.9.0.7', { clientRoute: '10.9.0.0/16' })
    await openForm('Edit static route 10.9.0.0/16')
    expect(await screen.findByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
    expect(screen.queryByText(/leads to your own device/)).not.toBeInTheDocument()
    await click('Cancel')
    await click('Delete static route 10.9.0.0/16')
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/not known whether the router reaches your own device/)
    expect(dialog).not.toHaveTextContent(/The router reaches your own device/)
    await click('Cancel')
    await click('Delete static route 10.10.0.0/16')
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('10.10.0.0/16') }])
  })

  it('asks in general if the user is connected through a proxy, also about the route to that', async () => {
    loadClient('10.9.0.7', { proxied: true, clientRoute: '10.9.0.0/16' })
    renderWithProviders(<StaticRoutesPage />)
    for (const destination of ['10.9.0.0/16', '10.10.0.0/16']) {
      await userEvent.click((await screen.findAllByRole('button', { name: `Delete static route ${destination}` }))[0])
      expect(await screen.findByRole('dialog')).toHaveTextContent(/not known whether the router reaches your own device/)
      await click('Cancel')
    }
    expect(queuedOps()).toEqual([])
  })

  it('asks only about the routes that can contain the own device if only part of the addresses is known', async () => {
    server.use(
      http.get('/api/access-addresses', () =>
        HttpResponse.json({ client: '10.9.0.7', clientRoute: '10.9.0.0/24', clientGateways: [], gateways: [], incomplete: true }),
      ),
    )
    renderWithProviders(<StaticRoutesPage />)
    await userEvent.click((await screen.findAllByRole('button', { name: 'Delete static route 10.9.0.0/16' }))[0])
    expect(await screen.findByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
    await click('Cancel')
    await click('Delete static route 10.10.0.0/16')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'delete', path: path('10.10.0.0/16') }])
  })

  it('keeps the question open while a new try to load the addresses is on its way and fails too', async () => {
    let fail: () => void = () => {}
    let tries = 0
    server.use(
      http.get('/api/access-addresses', async () => {
        if (++tries > 1) await new Promise<void>((resolve) => (fail = resolve))
        return HttpResponse.json({ error: 'unreachable' }, { status: 502 })
      }),
    )
    const { queryClient } = renderWithProviders(<StaticRoutesPage />)
    await userEvent.click((await screen.findAllByRole('button', { name: 'Delete static route 10.10.0.0/16' }))[0])
    expect(await screen.findByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
    const retry = queryClient.refetchQueries({ queryKey: ['access-addresses'] })
    await waitFor(() => expect(tries).toBe(2))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fail()
    await act(() => retry)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
  })

  it('locks the delete button while the addresses of the own device load', async () => {
    let answer: () => void = () => {}
    const loading = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.get('/api/access-addresses', async () => {
        await loading
        return HttpResponse.json({ client: '10.9.0.7', clientRoute: '10.9.0.0/16', clientInterface: 'eth0', clientGateways: [], gateways: [], incomplete: false })
      }),
    )
    renderWithProviders(<StaticRoutesPage />)
    const button = (await screen.findAllByRole('button', { name: 'Delete static route 10.9.0.0/16' }))[0]
    expect(button).toHaveAttribute('aria-disabled', 'true')
    answer()
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled', 'true'))
    await userEvent.click(button)
    expect(await screen.findByText(/reaches your own device \(10\.9\.0\.7\)/)).toBeInTheDocument()
  })

  it('warns about the next route to the own device, but not about an unused one', async () => {
    const over = (options = {}) => ({ 'next-hop': { '192.0.2.1': options } })
    const route = { '10.0.0.0/8': over(), '10.20.0.0/16': over(), '10.20.0.0/24': over({ disable: {} }) }
    server.use(
      http.get('/api/access-addresses', () =>
        HttpResponse.json({ client: '10.20.0.7', clientRoute: '10.20.0.0/16', clientInterface: 'eth0', clientGateways: [], gateways: [], incomplete: false }),
      ),
      http.get('/api/config/tree', ({ request }) =>
        HttpResponse.json({
          data: new URL(request.url).searchParams.get('path') === 'protocols' ? { static: { route } } : null,
        }),
      ),
    )
    await openForm('Edit static route 10.20.0.0/16')
    await screen.findByText(/leads to your own device/)
    await click('Cancel')
    await click('Delete static route 10.20.0.0/24')
    expect(queuedOps()).toHaveLength(1)
    for (const destination of ['10.20.0.0/16', '10.0.0.0/8']) {
      await click(`Delete static route ${destination}`)
      expect(await screen.findByText(/reaches your own device/)).toBeInTheDocument()
      await click('Delete')
    }
    expect(queuedOps()).toHaveLength(3)
  })

  describe('in a VRF', () => {
    const inVrf = (...rest: string[]) => ['vrf', 'name', 'red', 'protocols', 'static', ...rest]
    const RED = { static: { route: { '0.0.0.0/0': { 'next-hop': { '192.0.2.9': {} } } } }, failover: { route: { '0.0.0.0/0': {} } } }

    beforeEach(() =>
      server.use(
        http.get('/api/config/tree', ({ request }) => {
          const path = new URL(request.url).searchParams.get('path')
          const data = { protocols: PROTOCOLS, vrf: { name: { red: { table: '160', protocols: RED } } }, 'vrf,name,red,protocols': RED }
          return HttpResponse.json({ data: data[path as keyof typeof data] ?? null })
        }),
      ),
    )

    it('shows and changes the routes of the VRF, which has no other tables', async () => {
      renderWithProviders(<StaticRoutesPage />, { route: '/protocols/static?vrf=red' })
      expect(await screen.findByRole('region', { name: 'IPv4 routes' })).toBeInTheDocument()
      expect(choice('VRF')).toHaveValue('red')
      expect(cells('IPv4 routes')).toEqual([['0.0.0.0/0Default routeAfter failover', '192.0.2.9', '']])
      expect(screen.queryByRole('combobox', { name: 'Routing table' })).not.toBeInTheDocument()
      expect(screen.queryByRole('combobox', { name: 'Route map' })).not.toBeInTheDocument()

      await click('Add IPv6 route')
      await fill(field('Destination'), '2001:db8::/32')
      await click('Add next hop')
      await fill(field('Address'), '2001:db8::1')
      await click('Queue changes')
      expect(queuedOps()).toEqual([{ op: 'set', path: inVrf('route6', '2001:db8::/32', 'next-hop', '2001:db8::1') }])
      expect(cells('IPv6 routes')).toEqual([['2001:db8::/32New', '2001:db8::1', '']])

      await click('Delete static route 0.0.0.0/0 in VRF red')
      expect(await screen.findByText(/default route in VRF red/)).toBeInTheDocument()
      await click('Delete')
      expect(queuedOps()[1]).toEqual({ op: 'delete', path: inVrf('route', '0.0.0.0/0') })
    })

    it('asks about a route that can lead to the own device, which can be in the VRF', async () => {
      loadClient('10.1.0.7')
      const hop = { 'next-hop': { '192.0.2.9': {} } }
      const protocols = { static: { route: { '10.1.0.0/16': hop, '10.2.0.0/16': hop } } }
      server.use(
        http.get('/api/config/tree', ({ request }) => {
          const path = new URL(request.url).searchParams.get('path')
          const data = { vrf: { name: { red: { table: '160', protocols } } }, 'vrf,name,red,protocols': protocols }
          return HttpResponse.json({ data: data[path as keyof typeof data] ?? null })
        }),
      )
      renderWithProviders(<StaticRoutesPage />, { route: '/protocols/static?vrf=red' })
      await userEvent.click(await screen.findByRole('button', { name: 'Edit static route 10.1.0.0/16 in VRF red' }))
      expect(await screen.findByText(/not known whether the router reaches your own device/)).toBeInTheDocument()
      await click('Cancel')
      await click('Delete static route 10.1.0.0/16 in VRF red')
      expect(screen.getByRole('dialog')).toHaveTextContent(/not known whether the router reaches your own device/)
      await click('Cancel')
      await click('Delete static route 10.2.0.0/16 in VRF red')
      expect(queuedOps()).toEqual([{ op: 'delete', path: inVrf('route', '10.2.0.0/16') }])
    })

    it('deletes the empty node with the last route, and restores both', async () => {
      renderWithProviders(<StaticRoutesPage />, { route: '/protocols/static?vrf=red' })
      await userEvent.click(await screen.findByRole('button', { name: 'Delete static route 0.0.0.0/0 in VRF red' }))
      await click('Delete')
      expect(queuedOps()).toEqual([
        { op: 'delete', path: inVrf('route', '0.0.0.0/0') },
        { op: 'delete', path: inVrf() },
      ])
      expect(cells('IPv4 routes')[0][0]).toContain('To be deleted')
      await click('Restore static route 0.0.0.0/0 in VRF red')
      expect(queuedOps()).toEqual([])
    })

    it.each([
      ['10.1.0.0/16', '2001:db8::/32'],
      ['2001:db8::/32', '10.1.0.0/16'],
    ])('restores %s without the other deleted route', async (first, second) => {
      const hop = { 'next-hop': { '192.0.2.9': {} } }
      const protocols = { static: { route: { '10.1.0.0/16': hop }, route6: { '2001:db8::/32': hop } } }
      server.use(
        http.get('/api/config/tree', ({ request }) => {
          const path = new URL(request.url).searchParams.get('path')
          const data = { vrf: { name: { red: { table: '160', protocols } } }, 'vrf,name,red,protocols': protocols }
          return HttpResponse.json({ data: data[path as keyof typeof data] ?? null })
        }),
      )
      const node = (destination: string) => inVrf(destination.includes(':') ? 'route6' : 'route', destination)
      const button = (kind: string, destination: string) => click(`${kind} static route ${destination} in VRF red`)
      renderWithProviders(<StaticRoutesPage />, { route: '/protocols/static?vrf=red' })
      await screen.findByText(first)
      await button('Delete', first)
      await button('Delete', second)
      expect(screen.getByRole('dialog')).toHaveTextContent(/keeps using what is deleted here until the next commit/)
      await click('Delete')
      expect(queuedOps()).toHaveLength(3)

      await button('Restore', first)
      expect(queuedOps()).toEqual([{ op: 'delete', path: node(second) }])
      // Now this is the last one, and the other one can be restored.
      await button('Delete', first)
      await click('Delete')
      await button('Restore', second)
      expect(queuedOps()).toEqual([{ op: 'delete', path: node(first) }])
      await button('Restore', first)
      expect(queuedOps()).toEqual([])
    })

    it('also deletes the empty node if a new route is dropped last', async () => {
      const added = { op: 'set' as const, path: inVrf('route6', '2001:db8::/32', 'blackhole') }
      usePendingChangesStore.getState().add({ op: added, label: '' })
      renderWithProviders(<StaticRoutesPage />, { route: '/protocols/static?vrf=red' })
      await userEvent.click(await screen.findByRole('button', { name: 'Delete static route 0.0.0.0/0 in VRF red' }))
      await click('Delete')
      expect(queuedOps()).toEqual([added, { op: 'delete', path: inVrf('route', '0.0.0.0/0') }])
      await click('Delete static route 2001:db8::/32 in VRF red')
      expect(queuedOps()).toEqual([
        { op: 'delete', path: inVrf('route', '0.0.0.0/0') },
        { op: 'delete', path: inVrf() },
      ])
      await click('Restore static route 0.0.0.0/0 in VRF red')
      expect(queuedOps()).toEqual([])

    })

    it('says if the VRFs cannot be loaded', async () => {
      server.use(
        http.get('/api/config/tree', ({ request }) =>
          new URL(request.url).searchParams.get('path') === 'vrf'
            ? HttpResponse.json({ error: 'unreachable' }, { status: 502 })
            : HttpResponse.json({ data: PROTOCOLS }),
        ),
      )
      renderWithProviders(<StaticRoutesPage />)
      expect(await screen.findByText('Failed to load the VRFs.')).toBeInTheDocument()
      expect(await screen.findByRole('region', { name: 'IPv4 routes' })).toBeInTheDocument()
    })

    it('also offers a VRF that is only queued, and none that is deleted or unknown', async () => {
      usePendingChangesStore.setState({
        changes: [
          { id: '1', label: '', op: { op: 'set', path: ['vrf', 'name', 'new', 'table'], value: '170' } },
          { id: '2', label: '', op: { op: 'delete', path: ['vrf', 'name', 'red'] } },
        ],
      })
      renderWithProviders(<StaticRoutesPage />, { route: '/protocols/static?vrf=red' })
      expect(await screen.findByText(/no VRF red, or it is queued for deletion/)).toBeInTheDocument()
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
      await userEvent.selectOptions(choice('VRF'), 'new')
      await screen.findByRole('region', { name: 'IPv4 routes' })
      expect(cells('IPv4 routes')).toEqual([[]])
    })
  })

  describe('other tables', () => {
    const table = (...rest: string[]) => ['protocols', 'static', 'table', ...rest]

    async function openTable(address: string) {
      renderWithProviders(
        <Routes>
          <Route path="/protocols/static" element={<StaticRoutesPage />} />
          <Route path="/protocols/static/:table" element={<StaticRoutesPage />} />
        </Routes>,
        { route: address },
      )
      await screen.findByRole('region', { name: 'IPv4 routes' })
    }

    it('does not say "Not used" if the rules could not be loaded, and asks before its deletion', async () => {
      server.use(
        http.get('/api/config/tree', ({ request }) =>
          new URL(request.url).searchParams.get('path') === 'policy'
            ? HttpResponse.json({ error: 'unreachable' }, { status: 502 })
            : HttpResponse.json({ data: { protocols: PROTOCOLS, vrf: { name: { red: { table: '160' } } } }[new URL(request.url).searchParams.get('path') ?? ''] ?? {} }),
        ),
      )
      await openTable('/protocols/static/100')
      expect(await screen.findByText(/Failed to load which rules under Policy send traffic/)).toBeInTheDocument()
      expect(screen.queryByText('Not used')).not.toBeInTheDocument()
      await click('Delete table 100')
      expect(await screen.findByText(/not known which rules under Policy send traffic to it/)).toBeInTheDocument()
    })

    it('shows the routes of the chosen table and what uses it', async () => {
      await openTable('/protocols/static')
      const select = choice('Routing table')
      expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual([
        'main: the normal routes',
        '20',
        '100 (VPN)',
      ])
      await userEvent.selectOptions(select, '100')
      expect(cells('IPv4 routes')).toEqual([['0.0.0.0/0Default route', 'wg0', '']])
      expect(await screen.findByLabelText(/traffic that these send here: IPv4 policy route LAN\./)).toBeInTheDocument()
      expect(screen.queryByText('Not used')).not.toBeInTheDocument()
      await userEvent.selectOptions(select, '20')
      expect(await screen.findByText('Not used')).toBeInTheDocument()
    })

    it('adds, edits and deletes routes in it with the same form', async () => {
      await openTable('/protocols/static/20')
      await click('Add IPv6 route')
      expect(field('Destination')).toHaveValue('::/0')
      expect(screen.queryByText(/this is the default route/i)).not.toBeInTheDocument()
      await click('Add next hop')
      await fill(field('Address'), '2001:db8::1')
      await click('Queue changes')
      expect(queuedOps()).toEqual([{ op: 'set', path: table('20', 'route6', '::/0', 'next-hop', '2001:db8::1') }])
      expect(describeEntry(usePendingChangesStore.getState().changes).text).toBe('static route ::/0 in table 20')
    })

    it('asks before it deletes a table or its default route', async () => {
      await openTable('/protocols/static/100')
      await click('Delete static route 0.0.0.0/0 in table 100')
      expect(await screen.findByText(/is sent to this table takes the normal route/)).toBeInTheDocument()
      await click('Cancel')
      await click('Delete table 100')
      expect(await screen.findByText(/send traffic to it.*IPv4 policy route LAN/)).toBeInTheDocument()
      await click('Delete')
      expect(queuedOps()).toEqual([{ op: 'delete', path: table('100') }])
      expect(screen.getByRole('button', { name: 'Add IPv4 route' })).toBeDisabled()
    })

    it('adds a table and opens it', async () => {
      await openTable('/protocols/static')
      await click('Add table')
      await fill(field('Number'), '160')
      expect(screen.getByText('This is the table of the VRF red.')).toBeInTheDocument()
      await fill(field('Number'), '201')
      expect(screen.getByText('Enter a number from 1 to 200.')).toBeInTheDocument()
      await fill(field('Number'), '20')
      expect(screen.getByText('Table 20 already exists. Enter another one.')).toBeInTheDocument()
      await fill(field('Number'), '30')
      await fill(field('Description'), 'Second line')
      await click('Queue changes')
      expect(queuedOps()).toEqual([{ op: 'set', path: table('30', 'description'), value: 'Second line' }])
      expect(choice('Routing table')).toHaveValue('30')
      expect(cells('IPv4 routes')).toEqual([[]])
    })
  })
})

it('has only the options of a route that the router has, by its kind of path', async () => {
  const route = 'protocols static route *'
  routerHas([
    ...['next-hop * vrf', 'interface * segments', 'blackhole disable', 'reject tag'].map((option) => `${route} ${option}`),
    'protocols static route-map',
  ])
  await openForm('Add IPv4 route')
  await click('Add next hop')
  await userEvent.click(entry('next hop 1').getByRole('button', { name: 'More options' }))
  expect(entry('next hop 1').getByRole('combobox', { name: 'Through VRF' })).toBeInTheDocument()
  expect(entry('next hop 1').queryByRole('textbox', { name: 'SRv6 segments' })).not.toBeInTheDocument()
  await click('Add interface')
  await userEvent.click(entry('interface 1').getByRole('button', { name: 'More options' }))
  expect(entry('interface 1').getByRole('textbox', { name: 'SRv6 segments' })).toBeInTheDocument()

  await click('Remove next hop 1')
  await click('Remove interface 1')
  await userEvent.selectOptions(choice('Drop'), 'blackhole')
  expect(screen.getByRole('checkbox', { name: 'Disabled' })).toBeInTheDocument()
  await userEvent.selectOptions(choice('Drop'), 'reject')
  expect(field('Tag')).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Disabled' })).not.toBeInTheDocument()
})
