import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import { usePendingChangesStore } from '../../store/pendingChanges'
import VrfPage from './VrfPage'

const VRF_CONFIG = {
  name: {
    red: { table: '1000' },
    blue: { table: '200' },
  },
}
const POLICY = { 'route-map': { SOURCE: {} } }

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)

const names = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0].textContent)

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const isPolicy = new URL(request.url).searchParams.get('path') === 'policy'
      return HttpResponse.json({ data: isPolicy ? POLICY : VRF_CONFIG })
    }),
  )
})

async function openForm() {
  const user = userEvent.setup()
  renderWithProviders(<VrfPage />)
  await screen.findByText('red')
  await user.click(screen.getByRole('button', { name: 'Add VRF' }))
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Name' })).toHaveFocus())
  return user
}

describe('VrfPage', () => {
  it('lists the VRFs by name and sorts them by routing table as a number', async () => {
    const user = userEvent.setup()
    renderWithProviders(<VrfPage />)

    expect(await screen.findByText('1000')).toBeInTheDocument()
    expect(names()).toEqual(['blue', 'red'])
    await user.click(screen.getByRole('button', { name: 'Routing table' }))
    expect(names()).toEqual(['blue', 'red'])
    await user.click(screen.getByRole('button', { name: 'Routing table' }))
    expect(names()).toEqual(['red', 'blue'])
  })

  it('offers to add one when there are no VRFs', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: {} })))
    const user = userEvent.setup()
    renderWithProviders(<VrfPage />)

    const cell = await screen.findByRole('cell', { name: /no vrfs yet/i })
    await user.click(within(cell).getByRole('button', { name: 'Add VRF' }))
    expect(screen.getByRole('dialog', { name: 'Add VRF' })).toBeInTheDocument()
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<VrfPage />)
    expect(await screen.findByText(/failed to load vrf configuration/i)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('keeps the VRFs when only a refresh fails', async () => {
    const { queryClient } = renderWithProviders(<VrfPage />)
    await screen.findByText('red')
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    await queryClient.refetchQueries()

    expect(await screen.findByText(/failed to load vrf configuration/i)).toBeInTheDocument()
    expect(screen.getByText('red')).toBeInTheDocument()
  })

  it('asks before a VRF is disabled, and enables it again without a question', async () => {
    server.use(
      http.get('/api/config/tree', () =>
        HttpResponse.json({ data: { name: { red: { table: '1000' }, blue: { table: '200', disable: {} } } } }),
      ),
    )
    const user = userEvent.setup()
    renderWithProviders(<VrfPage />)
    await user.click(await screen.findByRole('button', { name: 'Disable VRF red' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('you lose access to this app')
    expect(queuedOps()).toEqual([])
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disable' }))
    await user.click(screen.getByRole('button', { name: 'Enable VRF blue' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['vrf', 'name', 'red', 'disable'] },
      { op: 'delete', path: ['vrf', 'name', 'blue', 'disable'] },
    ])
  })

  it('queues VRF deletion', async () => {
    const user = userEvent.setup()
    renderWithProviders(<VrfPage />)
    await user.click(await screen.findByRole('button', { name: 'Delete VRF blue' }))

    expect(queuedOps()).toEqual([{ op: 'delete', path: ['vrf', 'name', 'blue'] }])
  })

  it('only says what is lost where VyOS can delete all of it together', async () => {
    const vrf = (protocols: object) => ({ table: '100', protocols })
    const data = { name: { a: vrf({ static: { route: {} } }), b: vrf({ static: {} }) } }
    server.use(
      http.get('/api/config/tree', () => HttpResponse.json({ data })),
      http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.02' })),
    )
    renderWithProviders(<VrfPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete VRF a' }))
    const dialog = within(await screen.findByRole('dialog'))
    expect(await dialog.findByText('Its routes and routing protocols are deleted too.')).toBeInTheDocument()
    await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete VRF b' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: ['vrf', 'name', 'b'] }])
  })

  it('says what to delete first, because older versions reject it together', async () => {
    const vrf = (protocols: object) => ({ table: '100', protocols })
    const data = { name: { a: vrf({ static: { route: {} } }), b: vrf({ failover: {} }), c: vrf({ static: {} }) } }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
    const user = userEvent.setup()
    renderWithProviders(<VrfPage />)
    await user.click(await screen.findByRole('button', { name: 'Delete VRF b' }))
    expect(queuedOps()).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Delete VRF a' }))
    expect(await screen.findByText(/delete those first, commit/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Delete VRF c' }))
    expect(await screen.findByText(/has no routes.*delete “vrf name c protocols static”/)).toBeInTheDocument()
    expect(queuedOps()).toHaveLength(1)
  })

  it('names the DHCP servers that are deleted with a VRF', async () => {
    const dhcp = (...names: string[]) => ({ 'shared-network-name': Object.fromEntries(names.map((name) => [name, {}])) })
    const vrf = (service: object) => ({ table: '100', service })
    const data = {
      name: { a: vrf({ 'dhcp-server': dhcp('LAN', 'WIFI'), 'dhcpv6-server': dhcp('LAN6') }), b: vrf({ 'dhcp-server': {} }) },
    }
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ data })))
    renderWithProviders(<VrfPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete VRF a' }))
    expect(
      await screen.findByText('Its DHCP server is deleted too, with LAN and WIFI. Its DHCPv6 server is deleted too, with LAN6.'),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete VRF b' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: ['vrf', 'name', 'b'] }])
  })

  it.each([
    ['never comes', () => delay('infinite')],
    ['fails', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })],
  ])('takes any route map if the list of them %s', async (_, answer) => {
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        new URL(request.url).searchParams.get('path') === 'policy' ? answer() : HttpResponse.json({ data: VRF_CONFIG }),
      ),
    )
    const user = userEvent.setup()
    renderWithProviders(<VrfPage />)
    await user.click(await screen.findByRole('button', { name: 'Edit VRF blue' }))
    await user.click(screen.getByRole('button', { name: 'IPv6' }))
    await user.click(screen.getByRole('button', { name: 'Add IPv6 route map' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Routes from' }), 'any')
    await fill(screen.getByRole('combobox', { name: 'Route map' }), 'SOURCE')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['vrf', 'name', 'blue', 'ipv6', 'protocol', 'any', 'route-map'], value: 'SOURCE' },
    ])
  })

  it('asks before it drops a new VRF that a queued interface uses', async () => {
    const { add } = usePendingChangesStore.getState()
    add({ op: { op: 'set', path: ['vrf', 'name', 'green', 'table'], value: '300' }, label: '' })
    add({ op: { op: 'set', path: ['interfaces', 'dummy', 'dum1', 'vrf'], value: 'green' }, label: '' })
    renderWithProviders(<VrfPage />)
    const button = await screen.findByRole('button', { name: 'Delete VRF green' })
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(button)
    expect(await screen.findByText(/Still used by Interfaces: Dummy interface dum1\./)).toBeInTheDocument()
    expect(queuedOps()).toHaveLength(2)
  })

  it('names what else uses the VRF', async () => {
    const data = { vrf: VRF_CONFIG, protocols: { bfd: { peer: { '192.0.2.2': { vrf: 'blue' } } } } }
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path')
        return HttpResponse.json({ data: path === 'vrf' ? VRF_CONFIG : path ? null : data })
      }),
    )
    renderWithProviders(<VrfPage />)
    const button = await screen.findByRole('button', { name: 'Delete VRF blue' })
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'))
    await userEvent.click(button)
    expect(await screen.findByText(/Still used by Protocols: BFD peer 192\.0\.2\.2\./)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('shows what is queued and lets a deletion be undone', async () => {
    const user = userEvent.setup()
    renderWithProviders(<VrfPage />)
    await user.click(await screen.findByRole('button', { name: 'Delete VRF blue' }))
    expect(names()).toEqual(['blueTo be deleted', 'red'])

    await user.click(screen.getByRole('button', { name: 'Restore VRF blue' }))
    expect(names()).toEqual(['blue', 'red'])
    expect(queuedOps()).toEqual([])
  })

  it('drops a new VRF from the queue instead of deleting it', async () => {
    const user = await openForm()
    await user.keyboard('green')
    await user.type(screen.getByRole('textbox', { name: 'Routing table ID' }), '300{Enter}')
    expect(names()).toEqual(['blue', 'greenNew', 'red'])

    await user.click(screen.getByRole('button', { name: 'Delete VRF green' }))
    expect(names()).toEqual(['blue', 'red'])
    expect(queuedOps()).toEqual([])
  })

  it.each([
    ['green', { op: 'set' as const, path: ['vrf', 'name', 'green', 'table'], value: '300' }, 'VRF green already exists. Enter another one.'],
    ['red', { op: 'delete' as const, path: ['vrf', 'name', 'red'] }, /commit the deletion of vrf red/i],
  ])('treats the queued name %s as taken', async (name, op, error) => {
    usePendingChangesStore.getState().add({ op, label: '' })
    await openForm()
    await userEvent.keyboard(name)
    expect(screen.getByText(error)).toBeInTheDocument()
  })

  it('creates a new VRF with a name and routing table ID', async () => {
    const user = await openForm()
    await user.keyboard('green')
    await user.type(screen.getByRole('textbox', { name: 'Routing table ID' }), '300{Enter}')

    expect(queuedOps()).toEqual([{ op: 'set', path: ['vrf', 'name', 'green', 'table'], value: '300' }])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('changes the options of a VRF, but not its table', async () => {
    renderWithProviders(<VrfPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Edit VRF blue' }))
    expect(screen.getByRole('textbox', { name: 'Routing table ID' })).toHaveAttribute('readonly')
    await fill(screen.getByRole('textbox', { name: 'Description' }), 'Guests')
    await userEvent.click(screen.getByRole('checkbox', { name: 'Disabled' }))
    expect(screen.getByText(/you lose access to this app/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'IPv6' }))
    await userEvent.click(screen.getByRole('checkbox', { name: "Don't forward IPv6" }))
    await userEvent.click(screen.getByRole('button', { name: 'Add IPv6 route map' }))
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Routes from' }), 'ospfv3')
    await fill(screen.getByRole('combobox', { name: 'Route map' }), 'NONE')
    expect(screen.getByText('There is no route map NONE.')).toBeInTheDocument()
    await fill(screen.getByRole('combobox', { name: 'Route map' }), 'SOURCE')
    await userEvent.click(screen.getByRole('button', { name: 'Overlay network' }))
    await fill(screen.getByRole('textbox', { name: 'VNI' }), '5000')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
    const base = ['vrf', 'name', 'blue']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...base, 'description'], value: 'Guests' },
      { op: 'set', path: [...base, 'disable'] },
      { op: 'set', path: [...base, 'vni'], value: '5000' },
      { op: 'set', path: [...base, 'ipv6', 'disable-forwarding'] },
      { op: 'set', path: [...base, 'ipv6', 'protocol', 'ospfv3', 'route-map'], value: 'SOURCE' },
    ])
    expect(names()).toEqual(['blueDisabledChanged', 'red'])
  })

  it('opens the services of the router to all VRFs', async () => {
    renderWithProviders(<VrfPage />)
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Reachable from every VRF' }))
    await userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: ['vrf', 'bind-to-all'] }])
  })

  it('asks for the missing fields', async () => {
    const user = await openForm()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))

    expect(screen.getByText('Enter a name.')).toBeInTheDocument()
    expect(screen.getByText('Enter a routing table ID.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it.each([
    ['green', 'not-a-number', 'Enter a whole number.'],
    ['invalid name', '300', /use only letters/i],
    ['red', '300', 'VRF red already exists. Enter another one.'],
  ])('rejects name "%s" with routing table "%s"', async (name, table, error) => {
    const user = await openForm()
    await user.keyboard(name)
    await user.type(screen.getByRole('textbox', { name: 'Routing table ID' }), table)
    expect(screen.getByText(error)).toBeInTheDocument()

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
    expect(queuedOps()).toEqual([])
  })
})
