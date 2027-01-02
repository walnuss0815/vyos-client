import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders, routerHas } from '../../test/testUtils'
import VrrpPage from './VrrpPage'

const HA = {
  vrrp: {
    snmp: { trap: {} },
    group: {
      OUTSIDE: {
        interface: 'eth0',
        vrid: '10',
        address: { '192.0.2.254/24': {}, '192.0.2.253/24': { interface: 'eth3' } },
        'excluded-address': { '2001:db8::1/64': {} },
        authentication: { type: 'ah', password: '***' },
      },
      SPARE: { interface: 'eth1', vrid: '20', priority: '50', disable: {}, address: { '198.51.100.1': {} } },
    },
    'sync-group': { INTERNAL: { member: 'OUTSIDE', 'health-check': { ping: '192.0.2.9' } } },
  },
}
const groupPath = (name: string, ...rest: string[]) => ['high-availability', 'vrrp', 'group', name, ...rest]

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const section = (name: string) => within(screen.getByRole('region', { name }))
const queue = () => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
const cells = (name: string) =>
  section(name)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    )
const load = (ha: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: path === 'high-availability' ? ha : {} })
    }),
  )
const loadStatus = (groups: unknown[]) =>
  server.use(http.get('/api/high-availability/vrrp/status', () => HttpResponse.json({ groups })))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(HA)
  loadStatus([
    { name: 'OUTSIDE', interface: 'eth0', vrid: '10', state: 'MASTER', priority: '100', lastTransition: '2s' },
  ])
})

async function open(button?: string) {
  renderWithProviders(<VrrpPage />)
  await screen.findByRole('region', { name: 'Groups' })
  if (button) await click(button)
}

describe('VrrpPage', () => {
  it('lists the groups and sync groups', async () => {
    await open()
    expect(cells('Groups').map((row) => row.slice(0, -1))).toEqual([
      ['OUTSIDE', 'eth0', '10', '100', '192.0.2.254/24, 192.0.2.253/24 on eth3, 2001:db8::1/64 (excluded)', ''],
      ['SPAREDisabled', 'eth1', '20', '50', '198.51.100.1', ''],
    ])
    expect(cells('Sync groups')[0].slice(0, -1)).toEqual(['INTERNAL', 'OUTSIDE', 'ping 192.0.2.9'])
  })

  it('shows the live status', async () => {
    await open()
    expect(await screen.findByText('MASTER')).toBeInTheDocument()
    expect(cells('Live status')).toEqual([['OUTSIDE', 'MASTER', 'eth0', '10', '100', '2s ago']])
  })

  it('says when VRRP is not running', async () => {
    loadStatus([])
    load({ ...HA, disable: {} })
    await open()
    expect(await screen.findByText('Not running')).toBeInTheDocument()
    expect(screen.getByText(/switched off in the settings/)).toBeInTheDocument()
  })

  it('shows an error message when the configuration fails to load', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<VrrpPage />)
    expect(await screen.findByText(/failed to load the high availability configuration/i)).toBeInTheDocument()
  })

  it('adds a group with its addresses in one go', async () => {
    await open('Add group')
    await fill(field('Name'), 'INSIDE')
    await fill(choice('Interface'), 'eth1')
    await fill(field('Virtual router ID'), '5')
    await click('Add virtual address')
    await fill(field('Address'), '203.0.113.1/24')
    await queue()
    expect(queuedOps()).toEqual([
      { op: 'set', path: groupPath('INSIDE', 'interface'), value: 'eth1' },
      { op: 'set', path: groupPath('INSIDE', 'vrid'), value: '5' },
      { op: 'set', path: groupPath('INSIDE', 'address', '203.0.113.1/24') },
    ])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({ kind: 'new', text: 'VRRP group INSIDE' })
    expect(cells('Groups')[0][0]).toBe('INSIDENew')
  })

  it('asks for what VyOS needs', async () => {
    await open('Add group')
    await queue()
    expect(field('Name')).toHaveAccessibleDescription('Enter a name.')
    expect(choice('Interface')).toHaveAccessibleDescription('Enter an interface.')
    expect(field('Virtual router ID')).toHaveAccessibleDescription('Enter a number.')
    expect(screen.getByText('Add at least one address.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
  })

  it('accepts an unfinished group while high availability is off, as VyOS does', async () => {
    load({ ...HA, disable: {} })
    await open('Add group')
    await fill(field('Name'), 'LATER')
    await queue()
    expect(queuedOps()).toEqual([{ op: 'set', path: groupPath('LATER') }])
  })

  it('rejects what VyOS rejects', async () => {
    await open('Add group')
    await fill(choice('Interface'), 'eth0')
    await fill(field('Virtual router ID'), '10')
    await click('Add virtual address')
    await fill(field('Address'), '192.0.2.0/24')
    expect(field('Address')).toHaveAccessibleDescription(/is the whole network/)
    expect(field('Virtual router ID')).toHaveAccessibleDescription('Already used by OUTSIDE on this interface.')
    await fill(field('Address'), '192.0.2.1/24')

    await click('Add virtual address')
    await fill(screen.getAllByRole('textbox', { name: 'Address' })[1], '2001:db8::2/64')
    expect(screen.getByText(/IPv4 and IPv6 can't be mixed/)).toBeInTheDocument()

    await click('Unicast')
    await fill(field('Source address'), '2001:db8::3')
    expect(field('Source address')).toHaveAccessibleDescription('Enter an IPv4 address, like the virtual one.')
  })

  it('needs a type and a password for the authentication', async () => {
    await open('Add group')
    await click('Authentication')
    await fill(screen.getByLabelText('Password'), 'secret')
    await queue()
    expect(choice('Type')).toHaveAccessibleDescription('Choose a type, or remove the password.')

    await userEvent.clear(screen.getByLabelText('Password'))
    await userEvent.selectOptions(choice('Type'), 'ah')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(
      'Enter a password, or choose no authentication.',
    )
    await fill(screen.getByLabelText('Password'), 'longer than 8')
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter at most 8 characters.')
    expect(queuedOps()).toEqual([])
  })

  it('removes the authentication only with its password', async () => {
    await open('Edit VRRP group OUTSIDE')
    await userEvent.selectOptions(choice('Type'), '')
    await queue()
    expect(choice('Type')).toHaveAccessibleDescription('Choose a type, or remove the password.')
    await click('Remove Password')
    await queue()
    expect(queuedOps()).toEqual([{ op: 'delete', path: groupPath('OUTSIDE', 'authentication') }])
  })

  it('has no health check of its own in a sync group', async () => {
    await open('Edit VRRP group OUTSIDE')
    await click('Health check')
    await fill(field('Ping address'), '192.0.2.9')
    expect(field('Ping address')).toHaveAccessibleDescription('Not possible, because sync group INTERNAL has its own.')
  })

  it('deletes a group', async () => {
    await open('Delete VRRP group OUTSIDE')
    expect(queuedOps()).toEqual([{ op: 'delete', path: groupPath('OUTSIDE') }])
    expect(cells('Groups')[0][0]).toBe('OUTSIDETo be deleted')
  })

  it('adds a sync group', async () => {
    await open('Add sync group')
    await fill(field('Name'), 'EDGE')
    await userEvent.type(choice('Members'), 'NONE{Enter}')
    expect(choice('Members')).toHaveAccessibleDescription('NONE: There is no such VRRP group.')
    await click('Remove NONE')
    await userEvent.type(choice('Members'), 'SPARE')
    await queue()
    expect(queuedOps()).toEqual([
      {
        op: 'set',
        path: ['high-availability', 'vrrp', 'sync-group', 'EDGE', 'member'],
        value: 'SPARE',
        additive: true,
      },
    ])
  })

  it('changes the settings', async () => {
    await open()
    expect(screen.getByRole('checkbox', { name: 'Send SNMP traps' })).toBeChecked()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Switch off high availability' }))
    expect(queuedOps()).toEqual([])
    await fill(field('Interval (seconds)'), '0.5')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['high-availability', 'disable'] },
      { op: 'set', path: ['high-availability', 'vrrp', 'global-parameters', 'garp', 'interval'], value: '0.5' },
    ])
  })
})

describe('VrrpPage on other versions', () => {
  const vrrp = (...paths: string[]) => paths.map((path) => `high-availability vrrp ${path}`)
  const traps = () => screen.getByRole('checkbox', { name: 'Send SNMP traps' })
  const older = vrrp('snmp', 'group * health-check interval')

  it('switches the SNMP traps off and on where the router has them', async () => {
    routerHas(older)
    load({ vrrp: { snmp: {} } })
    await open()
    expect(traps()).toBeChecked()
    await userEvent.click(traps())
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'delete', path: ['high-availability', 'vrrp', 'snmp'] }])
  })

  it('switches them on there', async () => {
    routerHas(older)
    load({ vrrp: {} })
    await open()
    await userEvent.click(traps())
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['high-availability', 'vrrp', 'snmp'] }])
  })

  it('uses the newer name if the router has it', async () => {
    routerHas(vrrp('snmp trap'))
    load({ vrrp: {} })
    await open()
    expect(traps()).not.toBeChecked()
    await userEvent.click(traps())
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['high-availability', 'vrrp', 'snmp', 'trap'] }])
  })

  it('goes by the version without a list of options', async () => {
    server.use(http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version: '2026.11' })))
    load({ vrrp: {} })
    await open()
    await userEvent.click(traps())
    await click('Queue changes')
    expect(queuedOps()).toEqual([{ op: 'set', path: ['high-availability', 'vrrp', 'snmp', 'trap'] }])
  })

  it('has no timeout of the health check', async () => {
    routerHas(older)
    await open('Edit VRRP group OUTSIDE')
    await click('Health check')
    expect(field('Interval (seconds)')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Timeout (seconds)' })).not.toBeInTheDocument()
  })
})
