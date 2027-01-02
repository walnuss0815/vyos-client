import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { describeEntry } from '../../lib/describeChanges'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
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

// Reached through an address that no group has. With a name, it would not be known.
afterEach(() => vi.unstubAllGlobals())

beforeEach(() => {
  vi.stubGlobal('location', new URL('https://198.51.100.7/high-availability/vrrp'))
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
    expect(await screen.findByText('Master')).toBeInTheDocument()
    expect(cells('Live status')).toEqual([['OUTSIDE', 'Master', 'eth0', '10', '100', '2s ago']])
  })

  it('says when no group is active', async () => {
    loadStatus([])
    await open()
    expect(await screen.findByText('Not running')).toBeInTheDocument()
    expect(screen.getByText('There is no active group on the router.')).toBeInTheDocument()
  })

  it('shows no live status while it is paused, and the groups stay', async () => {
    load({ ...HA, disable: {} })
    await open()
    expect(within(screen.getByRole('group', { name: 'High availability' })).getByText('Paused')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Live status' })).not.toBeInTheDocument()
    expect(cells('Groups')).toHaveLength(2)
  })

  it('shows only the switch bar while it is off, and switches it on', async () => {
    load(undefined)
    renderWithProviders(<VrrpPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on High availability' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: ['high-availability'] }])
    expect(await screen.findByRole('region', { name: 'Groups' })).toBeInTheDocument()
  })

  it('asks before it pauses, names the virtual servers and keeps the settings', async () => {
    load({ ...HA, 'virtual-server': { web: {}, mail: {} } })
    await open()
    await click('Pause High availability')
    const dialog = within(screen.getByRole('dialog', { name: 'Pause High availability?' }))
    expect(dialog.getByText(/The virtual servers mail and web stop too/)).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await userEvent.click(dialog.getByRole('button', { name: 'Pause' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: ['high-availability', 'disable'] }])
    expect(cells('Groups')).toHaveLength(2)

    await click('Resume High availability')
    expect(queuedOps()).toEqual([
      { op: 'set', path: ['high-availability', 'disable'] },
      { op: 'delete', path: ['high-availability', 'disable'] },
    ])
  })

  it('leaves out the virtual servers in the question if there are none', async () => {
    await open()
    await click('Pause High availability')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('virtual servers')
  })

  describe('when this app is reached through a virtual address', () => {
    beforeEach(() => vi.stubGlobal('location', new URL('https://192.0.2.254/high-availability/vrrp')))

    it('asks before its group is disabled or deleted, and says so when all of it is paused', async () => {
      await open()
      await click('Disable VRRP group OUTSIDE')
      const dialog = within(screen.getByRole('dialog', { name: 'Disable VRRP group OUTSIDE?' }))
      expect(dialog.getByText(/You lose access to this app/)).toBeInTheDocument()
      expect(queuedOps()).toEqual([])
      await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))

      await click('Delete VRRP group OUTSIDE')
      expect(within(screen.getByRole('dialog')).getByText(/You lose access to this app/)).toBeInTheDocument()
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
      expect(queuedOps()).toEqual([])

      await click('Pause High availability')
      expect(within(screen.getByRole('dialog')).getByText(/virtual address of OUTSIDE/)).toBeInTheDocument()
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

      await click('Disable VRRP group OUTSIDE')
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Disable' }))
      expect(queuedOps()).toEqual([{ op: 'set', path: groupPath('OUTSIDE', 'disable') }])
    })
  })

  it('says in the question what stops, one or several', async () => {
    await open()
    await click('Pause High availability')
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'The VRRP group OUTSIDE stops, so this router no longer takes over for it. Its settings stay.',
    )
  })

  describe('when the address bar has another form of the virtual address', () => {

    it('asks in general if the app is reached by a name', async () => {
      vi.stubGlobal('location', new URL('https://router.example.net/high-availability/vrrp'))
      await open()
      await click('Pause High availability')
      expect(within(screen.getByRole('dialog')).getByRole('alert')).toHaveTextContent(
        'You can lose access to this app if you reach it through a virtual address of OUTSIDE.',
      )
    })
  })

  it('has a note, but no question, if a tunnel can end at a virtual address', async () => {
    vi.stubGlobal('location', new URL('https://localhost/high-availability/vrrp'))
    const note = /through a tunnel to a virtual address, you can lose access/
    await open()
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    await click('Pause High availability')
    expect(screen.getByRole('dialog')).toHaveTextContent(note)
    expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))

    await click('Disable VRRP group OUTSIDE')
    expect(queuedOps()).toHaveLength(1)
    expect(await screen.findByText(note)).toBeInTheDocument()
    await click('Enable VRRP group OUTSIDE')
    expect(screen.queryByText(note)).not.toBeInTheDocument()

    await click('Delete VRRP group OUTSIDE')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await screen.findByText(note)).toBeInTheDocument()
  })

  describe('through a tunnel', () => {
    const note = /through a tunnel to a virtual address, you can lose access/
    beforeEach(() => vi.stubGlobal('location', new URL('https://localhost/high-availability/vrrp')))

    it('has no note if nothing stops that runs on the router', async () => {
      await open()
      queueChanges([{ op: 'set', path: groupPath('SPARE', 'description'), value: 'x' }], { kind: 'changed', text: 'x' })
      expect((await screen.findAllByText('Changed')).length).toBeGreaterThan(0)
      expect(screen.queryByText(note)).not.toBeInTheDocument()
      await click('Delete VRRP group SPARE')
      expect(screen.queryByText(note)).not.toBeInTheDocument()
    })

    it('has no note while high availability is paused on the router', async () => {
      load({ ...HA, disable: {} })
      await open()
      await click('Delete VRRP group OUTSIDE')
      expect(await screen.findByText('To be deleted')).toBeInTheDocument()
      expect(screen.queryByText(note)).not.toBeInTheDocument()
    })

    it('has a note in the form if an address goes', async () => {
      await open('Edit VRRP group OUTSIDE')
      const dialog = within(screen.getByRole('dialog'))
      await fill(dialog.getByRole('textbox', { name: 'Description' }), 'x')
      expect(dialog.queryByText(note)).not.toBeInTheDocument()
      await userEvent.click(dialog.getByRole('button', { name: 'Remove virtual address 2' }))
      expect(dialog.getByText(note)).toBeInTheDocument()
    })
  })

  describe('when the app is reached by a name', () => {
    beforeEach(() => vi.stubGlobal('location', new URL('https://router.example.net/high-availability/vrrp')))

    it('warns if an address of the group changes or goes, but not for a new group', async () => {
      await open('Edit VRRP group OUTSIDE')
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.queryByText(/can lose access/)).not.toBeInTheDocument()
      await userEvent.click(dialog.getByRole('button', { name: 'Remove virtual address 2' }))
      expect(dialog.getByText(/You can lose access to this app if you reach it through a virtual address of OUTSIDE/)).toBeInTheDocument()
      await click('Cancel')
      await userEvent.click(screen.getByRole('button', { name: 'Discard' }))

      queueChanges(
        [
          { op: 'set', path: groupPath('NEW', 'interface'), value: 'eth1' },
          { op: 'set', path: groupPath('NEW', 'address', '192.0.2.99/24') },
        ],
        { kind: 'new', text: 'VRRP group NEW' },
      )
      await userEvent.click(await screen.findByRole('button', { name: 'Edit VRRP group NEW' }))
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove virtual address 1' }))
      expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  describe('in the form of a group that carries the address of this app', () => {
    beforeEach(() => vi.stubGlobal('location', new URL('https://192.0.2.254/high-availability/vrrp')))

    it('warns in red if it is disabled, or if the address goes', async () => {
      await open('Edit VRRP group OUTSIDE')
      const dialog = within(screen.getByRole('dialog'))
      expect(dialog.queryByText(/You lose access to this app/)).not.toBeInTheDocument()
      await userEvent.click(dialog.getByRole('checkbox', { name: 'Disabled' }))
      expect(dialog.getByText(/You lose access to this app/)).toBeInTheDocument()
      await userEvent.click(dialog.getByRole('checkbox', { name: 'Disabled' }))
      expect(dialog.queryByText(/You lose access to this app/)).not.toBeInTheDocument()

      // The group has another address, so only the last one of those that it carries matters.
      await userEvent.click(dialog.getByRole('button', { name: 'Remove virtual address 1' }))
      expect(dialog.getByText(/You lose access to this app/)).toBeInTheDocument()
    })
  })

  it('disables a group from its row', async () => {
    await open()
    await click('Disable VRRP group OUTSIDE')
    expect(queuedOps()).toEqual([{ op: 'set', path: groupPath('OUTSIDE', 'disable') }])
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
    expect(screen.queryByRole('checkbox', { name: /switch off/i })).not.toBeInTheDocument()
    await fill(field('Interval (seconds)'), '0.5')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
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
