import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import IsisPage from './IsisPage'
import OpenfabricPage from './OpenfabricPage'

const NET = '49.0001.1920.0000.2001.00'
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
// An empty list has its add button twice.
const click = async (name: string | RegExp) => userEvent.click((await screen.findAllByRole('button', { name }))[0])
const queueDrawer = () =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const text = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const check = (name: string) => screen.getByRole('checkbox', { name })
const rowsOf = async (name: string) =>
  within(await screen.findByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent)

function load(config: Record<string, unknown>) {
  const data: Record<string, unknown> = {
    interfaces: { ethernet: { eth1: { address: '192.0.2.1/24' }, eth2: {}, eth3: { vrf: 'red' } }, wireguard: { wg0: { mtu: '1420' } } },
    policy: { 'route-map': { FILTER: {} } },
    ...config,
  }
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
})

describe('IS-IS', () => {
  const isis = (...path: string[]) => ['protocols', 'isis', ...path]
  const on = { net: NET, interface: { eth1: {} } }

  it('is switched on with a suggested NET and an interface', async () => {
    load({ protocols: {} })
    renderWithProviders(<IsisPage />)
    await click('Switch on IS-IS')
    await click('Queue changes')
    expect(text('Address of this router (NET)')).toHaveAccessibleDescription('Enter a NET.')
    expect(choice('First interface')).toHaveAccessibleDescription('Enter an interface.')
    await fill(text('Address of this router (NET)'), '192.0.2.1')
    expect(text('Address of this router (NET)')).toHaveAccessibleDescription(/Enter a NET like/)
    await fill(text('Address of this router (NET)'), '')
    await click(`Use ${NET}, made from 192.0.2.1`)
    expect(text('Address of this router (NET)')).toHaveValue(NET)
    await fill(choice('First interface'), 'eth1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: isis('net'), value: NET },
      { op: 'set', path: isis('interface', 'eth1') },
    ])
    expect(await rowsOf('Interfaces')).toEqual(['eth1Newas in the settings10defaultnone'])
    expect(screen.queryByText('VyOS will reject the next commit')).not.toBeInTheDocument()
  })

  it('shows the live neighbors of a VRF', async () => {
    load({
      vrf: { name: { red: { table: '100' } } },
      'vrf,name,red,protocols': { isis: { net: NET, interface: { eth3: { 'circuit-type': 'level-2-only', passive: {} } } } },
    })
    const asked: (string | null)[] = []
    server.use(
      http.get('/api/protocols/isis/neighbors', ({ request }) => {
        asked.push(new URL(request.url).searchParams.get('vrf'))
        return HttpResponse.json({
          neighbors: [
            { name: 'core1', interface: 'eth3', level: 1, state: 'Up' },
            { name: 'core1', interface: 'eth3', level: 2, state: 'Initializing' },
            { name: '1920.0000.2003', interface: 'eth4', level: 3, state: 'Down' },
          ],
        })
      }),
    )
    renderWithProviders(<IsisPage />, { route: '/protocols/isis?vrf=red' })
    await screen.findByText('Up')
    expect(await rowsOf('Live status')).toEqual([
      '1920.0000.2003eth4Levels 1 and 2Down ',
      'core1eth3Level 1Up ',
      "core1eth3Level 2Connecting it doesn't hear this router yet",
    ])
    expect(asked).toEqual(['red'])
    expect(await rowsOf('Interfaces')).toEqual(['eth3PassiveLevel 210defaultnone'])
    // LDP only works outside of VRFs.
    await click('Traffic engineering and LDP (MPLS)')
    expect(screen.queryByRole('checkbox', { name: /LDP/ })).not.toBeInTheDocument()

    await click('Add interface')
    await fill(choice('Interface'), 'eth1')
    expect(choice('Interface')).toHaveAccessibleDescription("eth1 doesn't belong to VRF red.")
    await fill(choice('Interface'), '')
    await click('Cancel')
    await click('Remove IS-IS in VRF red')
    expect(screen.getByRole('dialog')).toHaveTextContent(/until the next commit that adds or changes something/)
  })

  it('protects an interface with a password that is never shown', async () => {
    load({ protocols: { isis: on } })
    renderWithProviders(<IsisPage />)
    await click('Edit IS-IS interface eth1')
    expect(screen.queryByText(/neighbors on eth1 are lost/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Protection'), 'md5')
    expect(screen.getByText(/neighbors on eth1 are lost/)).toBeInTheDocument()
    await queueDrawer()
    expect(screen.getByLabelText(/^Password/)).toHaveAccessibleDescription('Enter a password.')
    expect(screen.getByLabelText(/^Password/)).toHaveAttribute('type', 'password')
    await fill(screen.getByLabelText(/^Password/), 'hunter2')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: isis('interface', 'eth1', 'password', 'md5'), value: 'hunter2' }])
    expect(document.body).not.toHaveTextContent('hunter2')
  })

  it('warns about nothing if no neighbor is lost', async () => {
    load({ protocols: { isis: { ...on, interface: { eth1: { 'circuit-type': 'level-1' }, lo: {} } } } })
    renderWithProviders(<IsisPage />)
    expect(await rowsOf('Interfaces')).toEqual(['eth1Level 110defaultnone', 'loPassiveas in the settings10defaultnone'])
    await click('Edit IS-IS interface eth1')
    await userEvent.selectOptions(choice('Neighbors in'), 'level-1-2')
    expect(screen.queryByText(/are lost/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Neighbors in'), 'level-2-only')
    expect(screen.getByText(/neighbors on eth1 are lost/)).toBeInTheDocument()
    await userEvent.selectOptions(choice('Neighbors in'), 'level-1')
    await click('Cancel')
    await click('Edit IS-IS interface lo')
    await userEvent.click(check('Point-to-point'))
    expect(screen.queryByText(/are lost/)).not.toBeInTheDocument()
    await userEvent.click(check('Point-to-point'))
    await click('Cancel')
    await click('Delete IS-IS interface lo')
    expect(queuedOps()).toEqual([{ op: 'delete', path: isis('interface', 'lo') }])
  })

  it('forgets the tunnel of LFA with another method', async () => {
    load({ protocols: { isis: on } })
    renderWithProviders(<IsisPage />)
    await click('Edit IS-IS interface eth1')
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Backup routes' }))
    await userEvent.selectOptions(choice('If this link fails, level 1'), 'Another neighbor takes over (LFA)')
    await userEvent.click(check('Also through a tunnel to a farther router, level 1'))
    await userEvent.selectOptions(choice('If this link fails, level 1'), 'Any other way, with labels (TI-LFA)')
    expect(screen.queryByRole('checkbox', { name: /Also through a tunnel/ })).not.toBeInTheDocument()
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: isis('interface', 'eth1', 'fast-reroute', 'ti-lfa', 'level-1') }])
  })

  it('warns before neighbors are lost', async () => {
    load({ protocols: { isis: { ...on, interface: { eth1: {}, eth2: { passive: {} } } } } })
    renderWithProviders(<IsisPage />)
    await click('Delete IS-IS interface eth1')
    expect(screen.getByRole('dialog')).toHaveTextContent('The routes from IS-IS routers on eth1 are gone.')
    await click('Cancel')
    await click('Edit IS-IS interface eth1')
    await userEvent.click(check('Passive'))
    expect(screen.getByText(/The routes from IS-IS routers on eth1 are gone/)).toBeInTheDocument()
    await click('Cancel')
    await click('Delete IS-IS interface eth2')
    expect(queuedOps()).toEqual([{ op: 'delete', path: isis('interface', 'eth2') }])
    await userEvent.selectOptions(choice('Level'), 'level-1')
    expect(screen.getByText(/neighbors in the other level are lost/)).toBeInTheDocument()
    await fill(text('Address of this router (NET)'), '49.0001.1920.0000.2009.00')
    expect(screen.getByText(/this is a new router for the others/)).toBeInTheDocument()
  })

  it('redistributes for each level, and says that VyOS ignores the route map', async () => {
    load({ protocols: { isis: { ...on, level: 'level-2', redistribute: { ipv4: { static: { 'level-2': { metric: '5' } } } } } } })
    renderWithProviders(<IsisPage />)
    expect(await rowsOf('IPv4 redistribution')).toEqual(['staticmetric 5'])
    await click('Add source to IPv6 redistribution')
    await userEvent.selectOptions(choice('Source'), 'ospf6')
    await queueDrawer()
    expect(check('Announce in level 2')).toHaveAccessibleDescription('Choose at least one level.')
    expect(screen.queryByRole('checkbox', { name: 'Announce in level 1' })).not.toBeInTheDocument()
    await userEvent.click(check('Announce in level 2'))
    await fill(choice('Route map, level 2'), 'FILTER')
    expect(screen.queryByText(/VyOS ignores the route map/)).not.toBeInTheDocument()
    await fill(text('Metric, level 2'), '7')
    expect(screen.getByText(/VyOS ignores the route map/)).toBeInTheDocument()
    await fill(text('Metric, level 2'), '')
    await queueDrawer()
    const path = isis('redistribute', 'ipv6', 'ospf6')
    expect(queuedOps()).toEqual([
      { op: 'set', path },
      { op: 'set', path: [...path, 'level-2', 'route-map'], value: 'FILTER' },
    ])
  })

  it('says why VyOS would reject the commit', async () => {
    load({
      protocols: {
        isis: { net: NET, level: 'level-1', 'metric-style': 'narrow', interface: { wg0: { metric: '64' } }, redistribute: { ipv4: { bgp: { 'level-2': {} } } } },
      },
    })
    renderWithProviders(<IsisPage />)
    const problems = (await screen.findByText('VyOS will reject the next commit')).closest<HTMLElement>('[role="alert"]')!
    await waitFor(() => expect(problems).toHaveTextContent(/wg0 has an MTU of 1420. Set the largest announcement to 1417 bytes/))
    expect(problems).toHaveTextContent('narrow only allows metrics up to 63: change that of wg0.')
    expect(problems).toHaveTextContent(/only has level 1, but bgp is redistributed into the other one/)
    await click('Delete IS-IS interface wg0')
    await click('Delete')
    expect(problems).toHaveTextContent('IS-IS needs at least one interface.')
  })

  it('checks the settings that depend on each other', async () => {
    load({
      protocols: { isis: { ...on, 'segment-routing': { 'global-block': { 'low-label-value': '17000', 'high-label-value': '18000' } } } },
    })
    renderWithProviders(<IsisPage />)
    await fill(await screen.findByRole('textbox', { name: 'First label for all routers' }), '')
    await fill(text('Last label for all routers'), '')
    expect(text('First label for all routers')).toHaveAccessibleDescription(/can't remove the labels for all routers in one step/)
    await click('Timers')
    await fill(text('What this router announces is valid for (seconds)'), '1000')
    expect(text('What this router announces is valid for (seconds)')).toHaveAccessibleDescription(/at least 1200/)
    await click('More options')
    await userEvent.selectOptions(choice('Metric style'), 'narrow')
    await userEvent.selectOptions(choice('Topology'), 'ipv6-unicast')
    expect(choice('Topology')).toHaveAccessibleDescription('Only possible with the metric style wide.')
    await click('Wait before a calculation')
    await fill(text('After the first change (ms)'), '50')
    await click('Queue changes')
    expect(text('Quiet again after (ms)')).toHaveAccessibleDescription('Fill in all five, or none.')
    expect(queuedOps()).toEqual([])
  })
})

describe('OpenFabric', () => {
  const openfabric = (...path: string[]) => ['protocols', 'openfabric', ...path]
  const DOMAINS = {
    FAB: { 'domain-password': { md5: '••••••••' }, 'fabric-tier': '1', interface: { eth1: { 'address-family': { ipv4: {} } }, lo: { 'address-family': { ipv4: {} } } } },
    TWO: { interface: { eth2: { 'address-family': { ipv6: {} } } } },
  }

  it('is switched on with a domain', async () => {
    load({ protocols: {} })
    renderWithProviders(<OpenfabricPage />)
    await click('Switch on OpenFabric')
    await click(`Use ${NET}, made from 192.0.2.1`)
    await fill(text('Domain'), 'FAB')
    await fill(choice('First interface'), 'eth1')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: openfabric('net'), value: NET },
      { op: 'set', path: openfabric('domain', 'FAB', 'interface', 'eth1', 'address-family', 'ipv4') },
      { op: 'set', path: openfabric('domain', 'FAB', 'interface', 'eth1', 'address-family', 'ipv6') },
    ])
  })

  it('shows domains with their interfaces, and adds one', async () => {
    load({ protocols: { openfabric: { net: NET, domain: DOMAINS } } })
    renderWithProviders(<OpenfabricPage />)
    const fab = within(await screen.findByRole('group', { name: 'domain FAB' }))
    expect(fab.getByText('tier 1, with a password')).toBeInTheDocument()
    expect(fab.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual(['eth1IPv410none', 'loPassiveIPv410none'])

    await click('Add interface to FAB')
    await fill(choice('Interface'), 'eth2')
    expect(choice('Interface')).toHaveAccessibleDescription('eth2 is in domain TWO already.')
    await fill(choice('Interface'), 'eth3')
    await userEvent.click(check('IPv4'))
    await userEvent.click(check('IPv6'))
    await queueDrawer()
    expect(check('IPv4')).toHaveAccessibleDescription('Choose at least one.')
    await userEvent.click(check('IPv6'))
    // Not for OpenFabric.
    expect(screen.queryByRole('checkbox', { name: 'BFD' })).not.toBeInTheDocument()
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: openfabric('domain', 'FAB', 'interface', 'eth3', 'address-family', 'ipv6') },
    ])
  })

  it('moves an interface only after a commit, and needs one in each domain', async () => {
    load({ protocols: { openfabric: { net: NET, domain: DOMAINS } } })
    renderWithProviders(<OpenfabricPage />)
    await click('Delete OpenFabric interface eth2')
    await click('Delete')
    expect(await screen.findByText('Domain TWO needs at least one interface.')).toBeInTheDocument()
    await click('Add interface to FAB')
    await fill(choice('Interface'), 'eth2')
    expect(choice('Interface')).toHaveAccessibleDescription('Commit that eth2 is no longer in domain TWO first.')
  })

  it("keeps a password that VyOS can't remove", async () => {
    load({ protocols: { openfabric: { net: NET, domain: DOMAINS } } })
    renderWithProviders(<OpenfabricPage />)
    await click('Edit OpenFabric domain FAB')
    await userEvent.selectOptions(choice('Protection'), '')
    expect(choice('Protection')).toHaveAccessibleDescription(/VyOS can't remove it/)
    await queueDrawer()
    expect(queuedOps()).toEqual([])
    await userEvent.selectOptions(choice('Protection'), 'md5')
    await fill(screen.getByLabelText(/^Password/), 'new')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: openfabric('domain', 'FAB', 'domain-password', 'md5'), value: 'new' }])
  })
})

it('has only the options of IS-IS that the router has', async () => {
  const options = ['net', 'segment-routing srv6 locator', 'traffic-engineering enable', 'traffic-engineering address']
  routerHas(options.map((option) => `protocols isis ${option}`))
  load({ protocols: { isis: { net: NET, interface: { eth1: {} } } } })
  renderWithProviders(<IsisPage />)
  await click('Segment routing (IPv6)')
  expect(choice('Locator')).toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'Interface for the segments' })).not.toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: /Segments/ })).not.toBeInTheDocument()
  await click('Traffic engineering and LDP (MPLS)')
  expect(check('Announce data for traffic engineering')).toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Collect the data of all routers' })).not.toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: 'Pass the link states on' })).not.toBeInTheDocument()
  // The page with the links is missing too.
  expect(screen.queryByText(/Describe the links/)).not.toBeInTheDocument()
})
