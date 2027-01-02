import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import OSPFPage from './OSPFPage'
import OSPFv3Page from './OSPFv3Page'

const OSPF = {
  parameters: { 'router-id': '192.0.2.1' },
  area: {
    '0': { network: ['192.0.2.0/24', '198.51.100.0/24'], authentication: 'md5' },
    '1': { 'area-type': { stub: { 'no-summary': {} } }, range: { '10.1.0.0/16': { cost: '5' } } },
  },
  interface: {
    eth1: { passive: {}, authentication: { md5: { 'key-id': { '1': { 'md5-key': '•' }, '2': { 'md5-key': '•' } } } } },
    eth2: { cost: '10' },
  },
  redistribute: { static: { 'metric-type': '1' } },
}
const OSPFV3 = { area: { '0': {} }, interface: { eth1: { area: '0' } } }
const path = (...rest: string[]) => ['protocols', 'ospf', ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const check = (name: string) => screen.getByRole('checkbox', { name })
// An empty list has its add button twice.
const click = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
const entry = (name: string) => within(screen.getByRole('group', { name }))
const queue = async () =>
  userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const cells = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )
const load = (protocols: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'protocols' ? protocols : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load({ ospf: OSPF, ospfv3: OSPFV3 })
})

async function openForm(button: string, Page = OSPFPage) {
  renderWithProviders(<Page />)
  await userEvent.click((await screen.findAllByRole('button', { name: button }))[0])
  await screen.findByRole('dialog')
}

describe('OSPFPage', () => {
  it('shows areas, interfaces and redistribution', async () => {
    renderWithProviders(<OSPFPage />)
    await screen.findByText('192.0.2.0/24, 198.51.100.0/24')
    expect(cells('Areas')).toEqual([
      ['0', 'normal', '192.0.2.0/24, 198.51.100.0/24', 'md5', ''],
      ['1', 'stub, no summary', '', 'none', '10.1.0.0/16 cost 5'],
    ])
    expect(cells('Interfaces')).toEqual([
      ['eth1Passive', 'by network', 'automatic', 'default', 'md5, key 1, 2'],
      ['eth2', 'by network', '10', 'default', 'as the area'],
    ])
    expect(cells('Redistribution')).toEqual([['static', 'default', '1', '']])
  })

  it('switches OSPF on, and takes an area before the commit', async () => {
    load(null)
    renderWithProviders(<OSPFPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on OSPF' }))
    await click('Add area')
    expect(field('Area')).toHaveValue('0')
    await userEvent.type(choice('Networks'), '192.0.2.0/24{Enter}')
    await click('Add range')
    await fill(entry('range 1').getByRole('textbox', { name: 'Prefix' }), '192.0.0.0/16')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path() },
      { op: 'set', path: path('area', '0', 'network'), value: '192.0.2.0/24', additive: true },
      { op: 'set', path: path('area', '0', 'range', '192.0.0.0/16') },
    ])
  })

  it('adds a new key and keeps the others', async () => {
    await openForm('Edit OSPF interface eth1')
    expect(entry('key 1').getByRole('textbox', { name: 'Key ID' })).toHaveValue('1')
    expect(entry('key 2').getByRole('textbox', { name: 'Key ID' })).toHaveValue('2')
    await click('Add key')
    // It is passive.
    expect(screen.queryByText(/are lost until/)).not.toBeInTheDocument()
    expect(entry('key 3').getByRole('textbox', { name: 'Key ID' })).toHaveValue('3')
    await queue()
    expect(screen.getByText('Enter a key, or remove the entry.')).toBeInTheDocument()
    await fill(entry('key 3').getByLabelText(/^Key \*/), 'newkey')
    await click('Remove key 1')
    await queue()
    const keys = path('interface', 'eth1', 'authentication', 'md5', 'key-id')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...keys, '1'] },
      { op: 'set', path: [...keys, '3', 'md5-key'], value: 'newkey' },
    ])
  })

  it('warns that a new key is used at once', async () => {
    load({ ospf: { interface: { eth1: { authentication: { md5: { 'key-id': { '1': { 'md5-key': '•' } } } } } } } })
    await openForm('Edit OSPF interface eth1')
    expect(screen.queryByText(/are lost until/)).not.toBeInTheDocument()
    await click('Add key')
    expect(screen.getByText(/neighbors on eth1 are lost until/)).toBeInTheDocument()
  })

  it('needs a password to switch the method', async () => {
    await openForm('Edit OSPF interface eth1')
    await userEvent.selectOptions(choice('Method'), 'plaintext-password')
    await queue()
    expect(screen.getByText('Enter a password.')).toBeInTheDocument()
    await fill(screen.getByLabelText(/^Password/), 'toolongpassword')
    expect(screen.getByText('Up to 8 characters without spaces.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('takes either networks or areas of interfaces, like VyOS', async () => {
    await openForm('Edit OSPF interface eth2')
    await fill(choice('Area'), '0')
    expect(screen.getByText(/leave this empty: area 0 has networks/i)).toBeInTheDocument()
  })

  it('takes a network only in one area', async () => {
    await openForm('Edit OSPF area 1')
    await userEvent.type(choice('Networks'), '192.0.2.0/24{Enter}')
    expect(screen.getByText('192.0.2.0/24: Already in area 0.')).toBeInTheDocument()
  })

  it('announces a default route and stops it again', async () => {
    renderWithProviders(<OSPFPage />)
    await screen.findByRole('form', { name: 'OSPF settings' })
    await userEvent.click(check('Announce a default route'))
    await userEvent.click(check('Even without one of its own'))
    await click('Queue changes')
    const originate = path('default-information', 'originate')
    expect(queuedOps()).toEqual([
      { op: 'set', path: originate },
      { op: 'set', path: [...originate, 'always'] },
    ])
    await waitFor(() => expect(check('Announce a default route')).toBeChecked())
    await userEvent.click(check('Announce a default route'))
    await click('Queue changes')
    expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: originate })
  })

  it('adds a virtual link, and says when its keys are not used', async () => {
    load({ ospf: { ...OSPF, area: { ...OSPF.area, '0': {}, '2': {} } } })
    await openForm('Edit OSPF area 2')
    await click('Virtual links')
    await click('Add virtual link')
    const link = entry('virtual link 1')
    await fill(link.getByRole('textbox', { name: 'Router ID' }), '192.0.2.2')
    await userEvent.selectOptions(link.getByRole('combobox', { name: 'Method' }), 'md5')
    expect(link.getByText(/only uses the keys if area 0 has the authentication md5/)).toBeInTheDocument()
    await userEvent.click(link.getByRole('button', { name: 'Add key' }))
    await fill(link.getByLabelText(/^Key \*/), 'secret')
    await queue()
    expect(queuedOps()).toEqual([
      {
        op: 'set',
        path: path('area', '2', 'virtual-link', '192.0.2.2', 'authentication', 'md5', 'key-id', '1', 'md5-key'),
        value: 'secret',
      },
    ])
  })

  it('warns before the other end of a virtual link is lost', async () => {
    const authentication = { md5: { 'key-id': { '2': { 'md5-key': '••••••••' } } } }
    load({ ospf: { area: { '0': {}, '2': { 'virtual-link': { '192.0.2.2': { authentication } } } } } })
    await openForm('Edit OSPF area 2')
    const link = entry('virtual link 1')
    expect(link.queryByText(/are lost until/)).not.toBeInTheDocument()
    await userEvent.click(link.getByRole('button', { name: 'Add key' }))
    expect(link.getAllByRole('textbox', { name: 'Key ID' }).at(-1)).toHaveValue('3')
    expect(link.getByText(/neighbors on the virtual link to 192.0.2.2 are lost until/)).toBeInTheDocument()
  })

  it('has no warning for a virtual link that is only queued', async () => {
    load({ ospf: { area: { '0': {}, '2': {} } } })
    const key = path('area', '2', 'virtual-link', '192.0.2.2', 'authentication', 'md5', 'key-id', '1', 'md5-key')
    queueChanges([{ op: 'set', path: key, value: 'secret' }], { kind: 'changed', text: 'OSPF area 2' })
    await openForm('Edit OSPF area 2')
    const link = entry('virtual link 1')
    await userEvent.click(link.getByRole('button', { name: 'Add key' }))
    expect(link.getAllByRole('textbox', { name: 'Key ID' })).toHaveLength(2)
    expect(screen.queryByText(/are lost until/)).not.toBeInTheDocument()
  })

  it('warns if the authentication of an area differs from the one on the router', async () => {
    queueChanges([{ op: 'delete', path: path('area', '0', 'authentication') }], { kind: 'changed', text: 'OSPF area 0' })
    await openForm('Edit OSPF area 0')
    expect(screen.getByText(/neighbors on the links of area 0 that use its method are lost until/)).toBeInTheDocument()
    await userEvent.selectOptions(choice('Authentication'), 'md5')
    expect(screen.queryByText(/are lost until/)).not.toBeInTheDocument()
  })

  it('takes no virtual link in area 0 or a stub area, like VyOS', async () => {
    load({ ospf: { area: { '0': {}, '1': { 'area-type': { stub: {} }, 'virtual-link': { '192.0.2.2': {} } } } } })
    await openForm('Edit OSPF area 1')
    expect(screen.getByText('Not possible in an area of the type stub.')).toBeInTheDocument()
    await userEvent.selectOptions(choice('Area type'), '')
    expect(screen.queryByText(/^Not possible/)).not.toBeInTheDocument()
    await click('Cancel')
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))
    await click('Edit OSPF area 0')
    await click('Virtual links')
    await click('Add virtual link')
    expect(screen.getByText(/^Not possible in area 0/)).toBeInTheDocument()
  })

  it('takes no cost or other prefix for a range that is not announced', async () => {
    await openForm('Edit OSPF area 1')
    const range = entry('range 1')
    await userEvent.click(range.getByRole('checkbox', { name: "Don't announce" }))
    expect(range.getByRole('textbox', { name: 'Cost' })).toHaveAccessibleDescription(/^Leave this empty/)
    await fill(range.getByRole('textbox', { name: 'Cost' }), '')
    await fill(range.getByRole('textbox', { name: 'Announce as' }), '10.2.0.0/16')
    expect(range.getByRole('textbox', { name: 'Announce as' })).toHaveAccessibleDescription(/^Leave this empty/)
    await fill(range.getByRole('textbox', { name: 'Announce as' }), '')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('area', '1', 'range', '10.1.0.0/16', 'not-advertise') },
      { op: 'delete', path: path('area', '1', 'range', '10.1.0.0/16', 'cost') },
    ])
  })

  it('warns in red when the type of an area with links changes, and not for one without', async () => {
    load({ ospf: { area: { '0': {}, '1': {}, '2': {} }, interface: { eth2: { area: '1' } } } })
    await openForm('Edit OSPF area 1')
    expect(screen.queryByText(/are lost until/)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Area type'), 'stub')
    expect(screen.getByText(/neighbors on the links of area 1 are lost until/)).toBeInTheDocument()
    await userEvent.selectOptions(choice('Area type'), '')
    expect(screen.queryByText(/are lost until/)).not.toBeInTheDocument()
    await click('Cancel')
    await click('Edit OSPF area 2')
    await userEvent.selectOptions(choice('Area type'), 'stub')
    expect(screen.queryByText(/are lost until/)).not.toBeInTheDocument()
  })

  it('offers no type for area 0, but keeps one that is set', async () => {
    load({ ospf: { area: { '0.0.0.0': { 'area-type': { stub: {} } } } } })
    await openForm('Edit OSPF area 0.0.0.0')
    expect(choice('Area type')).not.toHaveAccessibleDescription(/Not possible/)
    await userEvent.selectOptions(choice('Area type'), 'nssa')
    expect(choice('Area type')).toHaveAccessibleDescription('Not possible in area 0.')
    await userEvent.selectOptions(choice('Area type'), 'stub')
    await click('Shortcut')
    await userEvent.selectOptions(choice('Direct routes through this area'), 'enable')
    expect(choice('Direct routes through this area')).toHaveAccessibleDescription('Not possible in area 0.')
  })

  it('says when VyOS does not use the password of an interface', async () => {
    const area = { '0': { network: '192.0.2.0/24', authentication: 'plaintext-password' }, '1': { network: '198.51.100.0/24' } }
    const eth2 = { authentication: { 'plaintext-password': '•' } }
    const unused = /only uses the password if the area has/
    load({ ospf: { area, interface: { eth2 } } })
    await openForm('Edit OSPF interface eth2')
    expect(screen.getByText(unused)).toBeInTheDocument()
    await userEvent.selectOptions(choice('Method'), 'null')
    expect(screen.queryByText(unused)).not.toBeInTheDocument()
    await userEvent.selectOptions(choice('Method'), 'plaintext-password')
    expect(screen.getByText(unused)).toBeInTheDocument()
  })

  it('says nothing about the password on versions that use it', async () => {
    server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.03' })))
    load({ ospf: { interface: { eth2: { authentication: { 'plaintext-password': '•' } } } } })
    await openForm('Edit OSPF interface eth2')
    await waitFor(() => expect(screen.queryByText(/only uses the password if/)).not.toBeInTheDocument())
  })

  it('looks at the area of the interface for its password', async () => {
    const area = { '0.0.0.0': { authentication: 'plaintext-password' }, '1': {} }
    load({ ospf: { area, interface: { eth2: { area: '0', authentication: { 'plaintext-password': '•' } } } } })
    await openForm('Edit OSPF interface eth2')
    expect(screen.queryByText(/only uses the password if/)).not.toBeInTheDocument()
    await fill(choice('Area'), '1')
    expect(screen.getByText(/only uses the password if/)).toBeInTheDocument()
  })

  it('warns before the neighbors of an area or an interface are lost', async () => {
    load({ ospf: { ...OSPF, interface: { ...OSPF.interface, eth2: { cost: '10', 'hello-interval': '5' }, eth3: { cost: '10' } } } })
    renderWithProviders(<OSPFPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Delete OSPF area 0' }))
    expect(screen.getByRole('dialog')).toHaveTextContent(/^.*routes from OSPF routers in area 0 are gone. You can lose access/)
    await click('Cancel')
    await click('Delete OSPF interface eth2')
    expect(screen.getByRole('dialog')).toHaveTextContent(/other OSPF routers on eth2 can need these settings/)
    await click('Cancel')
    expect(queuedOps()).toEqual([])

    await click('Edit OSPF interface eth2')
    await userEvent.click(check('Passive'))
    expect(screen.getByText(/routes from OSPF routers on eth2 are gone/)).toBeInTheDocument()
    await userEvent.click(check('Passive'))
    expect(screen.queryByText(/routes from OSPF routers on eth2/)).not.toBeInTheDocument()
    await click('Cancel')

    // Nothing is lost with an unused area, a passive interface or a cost.
    await click('Delete OSPF area 1')
    await click('Delete OSPF interface eth1')
    await click('Delete OSPF interface eth3')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: path('area', '1') },
      { op: 'delete', path: path('interface', 'eth1') },
      { op: 'delete', path: path('interface', 'eth3') },
    ])
  })

  it('rejects an access list that does not exist, like VyOS', async () => {
    await openForm('Edit OSPF area 1')
    await click('Filters between areas')
    await fill(choice('Networks from other areas'), '99')
    expect(await screen.findByText('There is no IPv4 access list 99.')).toBeInTheDocument()
  })

  it('sets rare options of an interface', async () => {
    await openForm('Edit OSPF interface eth1')
    await userEvent.click(check('BFD'))
    await fill(choice('BFD profile'), 'fast')
    await userEvent.click(check('Never passive'))
    expect(check('Passive')).not.toBeChecked()
    await click('More timers')
    await fill(field('Hellos per second'), '4')
    await fill(field('Dead interval (seconds)'), '40')
    expect(screen.getByText(/^Leave this empty: with several hellos/)).toBeInTheDocument()
    await fill(field('Dead interval (seconds)'), '')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('interface', 'eth1', 'bfd') },
      { op: 'set', path: path('interface', 'eth1', 'bfd', 'profile'), value: 'fast' },
      { op: 'set', path: path('interface', 'eth1', 'hello-multiplier'), value: '4' },
      { op: 'set', path: path('interface', 'eth1', 'passive', 'disable') },
    ])
  })

  it('warns about what ends or restarts all neighbors', async () => {
    renderWithProviders(<OSPFPage />)
    await screen.findByRole('form', { name: 'OSPF settings' })
    await userEvent.click(check('Passive on all interfaces'))
    expect(screen.getByText(/^The router loses its OSPF neighbors/)).toBeInTheDocument()
    await click('Compatibility')
    await userEvent.click(check('Opaque LSAs'))
    expect(screen.getByText(/restarts all OSPF neighbors/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('passive-interface'), value: 'default' },
      { op: 'set', path: path('capability', 'opaque') },
    ])
    expect(cells('Interfaces').map(([name]) => name)).toEqual(['eth1Passive', 'eth2Passive'])
  })

  it('adds a summary, and says that only one filter works for a source', async () => {
    load({ ospf: { 'access-list': { '10': { export: 'static' }, '20': { export: ['static', 'bgp'] } } } })
    renderWithProviders(<OSPFPage />)
    await screen.findByText('Only one filter works for each source: static is in several.')
    await click('Summaries of redistributed routes')
    await click('Add summary')
    await fill(entry('summary 1').getByRole('textbox', { name: 'Prefix' }), '0.0.0.0/0')
    expect(screen.getByText(/^VyOS ignores the default route here/)).toBeInTheDocument()
    await fill(entry('summary 1').getByRole('textbox', { name: 'Prefix' }), '10.0.0.0/8')
    await fill(entry('summary 1').getByRole('textbox', { name: 'Tag' }), '7')
    await userEvent.click(entry('summary 1').getByRole('checkbox', { name: "Don't announce" }))
    expect(screen.getByText(/^Leave this empty for routes/)).toBeInTheDocument()
    await fill(entry('summary 1').getByRole('textbox', { name: 'Tag' }), '')
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: path('summary-address', '10.0.0.0/8', 'no-advertise') }])
  })

  it('does not delete a prefix that VyOS can not delete', async () => {
    const segment = { index: { value: '1', 'explicit-null': {} } }
    load({ ospf: { 'segment-routing': { prefix: { '192.0.2.1/32': segment } } } })
    renderWithProviders(<OSPFPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove prefix 1' }))
    expect(screen.getByText(/^VyOS can't delete 192.0.2.1\/32 in one step/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
  })

  it('does not remove labels that VyOS can not remove', async () => {
    const labels = { 'low-label-value': '17000', 'high-label-value': '18000' }
    load({ ospf: { 'segment-routing': { 'global-block': labels } } })
    renderWithProviders(<OSPFPage />)
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Announce labels with OSPF' }))
    expect(screen.getByText(/^VyOS can't remove the labels for all routers in one step/)).toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([])
    await click('Remove OSPF')
    expect(await screen.findByText(/^First set the labels of segment routing/)).toBeInTheDocument()
  })

  it('removes OSPF only after a confirmation', async () => {
    renderWithProviders(<OSPFPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove OSPF' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path() }])
  })
})

describe('in a VRF', () => {
  const RED = { ospf: { interface: { eth1: { area: '0' } } }, ospfv3: { area: { '0': {} } } }
  const asked: (string | null)[] = []

  beforeEach(() => {
    asked.length = 0
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const tree = {
          protocols: { ospf: { ...OSPF, 'mpls-te': { enable: {} } } },
          vrf: { name: { red: { table: '160', protocols: RED } } },
          'vrf,name,red,protocols': RED,
          interfaces: { ethernet: { eth1: { vrf: 'red' }, eth2: {} } },
        }
        return HttpResponse.json({ data: tree[new URL(request.url).searchParams.get('path') as keyof typeof tree] ?? null })
      }),
      http.get('/api/protocols/ospf/neighbors', ({ request }) => {
        asked.push(new URL(request.url).searchParams.get('vrf'))
        const neighbor = { routerId: '192.0.2.77', interface: 'eth1', state: 'Full' }
        return HttpResponse.json({ neighbors: [neighbor] })
      }),
    )
  })

  it('shows and changes the OSPF of the VRF', async () => {
    renderWithProviders(<OSPFPage />, { route: '/protocols/ospf?vrf=red' })
    expect(await screen.findByText('192.0.2.77')).toBeInTheDocument()
    expect(asked).toEqual(['red'])
    expect(cells('Interfaces')).toEqual([['eth1', '0', 'automatic', 'default', 'as the area']])

    await click('Add interface')
    await fill(choice('Interface'), 'eth2')
    expect(await screen.findByText("eth2 doesn't belong to VRF red.")).toBeInTheDocument()
    await click('Cancel')
    await userEvent.click(screen.getByRole('button', { name: 'Discard' }))

    await click('Add area')
    await queue()
    expect(queuedOps()).toEqual([{ op: 'set', path: ['vrf', 'name', 'red', 'protocols', 'ospf', 'area', '0'] }])
    expect(usePendingChangesStore.getState().changes[0].summary).toEqual({ kind: 'new', text: 'OSPF area 0 in VRF red' })
  })

  it('says where the routing tables for redistribution are', async () => {
    renderWithProviders(<OSPFPage />, { route: '/protocols/ospf?vrf=red' })
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add source to Redistribution' }))[0])
    await userEvent.selectOptions(choice('Source'), 'another routing table')
    expect(screen.getByRole('button', { name: /of the router itself, without a VRF/ })).toBeInTheDocument()
  })

  it('says that a VRF keeps its routes until the next change', async () => {
    renderWithProviders(<OSPFPage />, { route: '/protocols/ospf?vrf=red' })
    await userEvent.click(await screen.findByRole('button', { name: 'Remove OSPF in VRF red' }))
    expect(screen.getByRole('dialog')).toHaveTextContent(/keeps using what is deleted here until the next commit/)
  })

  it('leaves out what VyOS only has for the router itself', async () => {
    renderWithProviders(<OSPFPage />, { route: '/protocols/ospf?vrf=red' })
    await screen.findByRole('form', { name: 'OSPF in VRF red settings' })
    expect(screen.queryByRole('button', { name: /MPLS/ })).not.toBeInTheDocument()
    await click('Compatibility')
    expect(screen.queryByRole('checkbox', { name: 'Opaque LSAs' })).not.toBeInTheDocument()
  })

  it.each(['/protocols/ospf', '/protocols/ospf?vrf=red'])('warns at %s that traffic engineering conflicts', async (route) => {
    renderWithProviders(<OSPFPage />, { route })
    expect(await screen.findByText(/uses traffic engineering, and VRF red has OSPF too/)).toBeInTheDocument()
  })
})

describe('OSPFv3Page', () => {
  it('shows only what OSPFv3 has', async () => {
    renderWithProviders(<OSPFv3Page />)
    await screen.findByRole('form', { name: 'OSPFv3 settings' })
    expect(cells('Areas')).toEqual([['0', 'normal', '']])
    expect(cells('Interfaces')).toEqual([['eth1', '0', 'automatic', 'default']])
    expect(screen.queryByRole('textbox', { name: 'Default metric' })).not.toBeInTheDocument()
  })


  it('takes no stub area as area 0, which the routing service of OSPFv3 rejects', async () => {
    await openForm('Edit OSPFv3 area 0', OSPFv3Page)
    await userEvent.selectOptions(choice('Area type'), 'stub')
    expect(choice('Area type')).toHaveAccessibleDescription('Not possible in area 0.')
  })
  it('has no networks, authentication or cost of the default route', async () => {
    await openForm('Edit OSPFv3 area 0', OSPFv3Page)
    await userEvent.selectOptions(choice('Area type'), 'nssa')
    expect(screen.queryByRole('combobox', { name: 'Networks' })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Cost of the default route' })).not.toBeInTheDocument()
    await userEvent.click(check('Announce a default route into the area'))
    await queue()
    const type = ['protocols', 'ospfv3', 'area', '0', 'area-type', 'nssa']
    expect(queuedOps()).toEqual([
      { op: 'set', path: type },
      { op: 'set', path: [...type, 'default-information-originate'] },
    ])
  })
})

it('has only the options of OSPF that the router has', async () => {
  routerHas(
    [
      ...['parameters router-id', 'parameters abr-type', 'default-information originate metric'],
      ...['interface * cost', 'interface * authentication md5 key-id * md5-key'],
    ].map((option) => `protocols ospf ${option}`),
  )
  renderWithProviders(<OSPFPage />)
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Announce a default route' }))
  const settings = within(screen.getByRole('form', { name: 'OSPF settings' }))
  expect(settings.getByRole('textbox', { name: 'Metric' })).toBeInTheDocument()
  expect(settings.queryByRole('combobox', { name: 'Metric type' })).not.toBeInTheDocument()
  await click('Compatibility')
  expect(choice('Type for border routers')).toBeInTheDocument()
  expect(settings.queryByRole('checkbox', { name: /RFC/ })).not.toBeInTheDocument()
  expect(settings.queryByText('Graceful restart')).not.toBeInTheDocument()

  await click('Edit OSPF interface eth2')
  expect(field('Cost')).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'Priority' })).not.toBeInTheDocument()
  expect(within(choice('Method')).getAllByRole('option').map((option) => option.textContent)).toEqual([
    'As set for the area',
    'plaintext-password',
    'md5',
  ])
})

describe('OSPF options with an older name', () => {
  const rfc1583 = () => check('Choose external routes like old routers (RFC 1583)')
  const opaque = () => check('Opaque LSAs')
  const queueSettings = async () =>
    userEvent.click(within(screen.getByRole('form', { name: /^OSPF.* settings$/ })).getByRole('button', { name: 'Queue changes' }))
  const older = ['parameters rfc1583-compatibility', 'parameters opaque-lsa', 'capability opaque']

  it('reads and writes them, and switches off both names', async () => {
    routerHas(older.map((option) => `protocols ospf ${option}`))
    load({ ospf: { parameters: { 'opaque-lsa': {} }, capability: { opaque: {} } } })
    renderWithProviders(<OSPFPage />)
    await userEvent.click(await screen.findByRole('checkbox', { name: /RFC 1583/ }))
    expect(screen.queryByRole('checkbox', { name: /RFC 7474/ })).not.toBeInTheDocument()
    expect(opaque()).toBeChecked()
    await userEvent.click(opaque())
    expect(screen.getByText(/restarts all OSPF neighbors/)).toBeInTheDocument()
    await queueSettings()
    expect(queuedOps()).toEqual([
      { op: 'set', path: path('parameters', 'rfc1583-compatibility') },
      { op: 'delete', path: path('capability', 'opaque') },
      { op: 'delete', path: path('parameters', 'opaque-lsa') },
    ])
    expect(rfc1583()).toBeChecked()
    expect(opaque()).not.toBeChecked()
  })

  it('changes nothing if the opaque LSAs are switched off and on again', async () => {
    routerHas(older.map((option) => `protocols ospf ${option}`))
    load({ ospf: { parameters: { 'opaque-lsa': {}, 'rfc1583-compatibility': {} } } })
    renderWithProviders(<OSPFPage />)
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Opaque LSAs' }))
    await userEvent.click(opaque())
    expect(opaque()).toBeChecked()
    expect(rfc1583()).toBeChecked()
    expect(screen.queryByText(/restarts all OSPF neighbors/)).not.toBeInTheDocument()
    expect(screen.queryByText('Your input is not queued yet.')).not.toBeInTheDocument()
  })
})
