import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import SnmpPage from './SnmpPage'

const SERVICE = {
  snmp: {
    contact: 'noc@example.com',
    community: { 's3cret-name': { authorization: 'rw', network: '192.0.2.0/24' }, zoo: {} },
    'trap-target': { '192.0.2.10': { community: 'hidden-community' } },
    v3: {
      engineid: '000000000000000000000002',
      view: { all: { oid: { '1': {} } } },
      group: { admins: { view: 'all' } },
      user: {
        alice: {
          group: 'admins',
          auth: { 'encrypted-password': 'hidden' },
          privacy: { 'encrypted-password': 'hidden' },
        },
      },
    },
  },
}
const PATH = ['service', 'snmp']
const V3 = [...PATH, 'v3']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
// A list without rows has a second button below it.
const clickFirst = (name: string) => userEvent.click(screen.getAllByRole('button', { name })[0])
const row = (name: RegExp) => screen.getByRole('row', { name })
const drawer = () => within(screen.getByRole('dialog'))
const queueDrawer = () => userEvent.click(drawer().getByRole('button', { name: 'Queue changes' }))
const load = (data: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? data : {} }),
    ),
  )

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  load(SERVICE)
})

const form = (name: string) => within(screen.getByRole('form', { name: `${name} settings` }))
const queueForm = (name: string) => userEvent.click(form(name).getByRole('button', { name: 'Queue changes' }))
const password = (label: string) => drawer().getByLabelText(new RegExp(`^${label}`))

async function open() {
  const { queryClient } = renderWithProviders(<SnmpPage />)
  await screen.findByRole('form', { name: 'SNMP settings' })
  return queryClient
}

describe('SnmpPage', () => {
  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<SnmpPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('can be switched on', async () => {
    load({})
    renderWithProviders(<SnmpPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Switch on SNMP' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: PATH }])
  })

  it('sets a VRF, what can be read, and programs', async () => {
    await open()
    await fill(choice('VRF'), 'mgmt')
    await click('What can be read')
    await userEvent.click(screen.getByRole('checkbox', { name: 'ip-forward' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'eth' }))
    await fill(field('At most this many interfaces'), '50')
    await click('Own values from programs')
    await click('Add program')
    await fill(field('Name'), 'temp')
    await fill(field('Program'), 'Temp.sh')
    expect(field('Program')).toHaveAccessibleDescription(/^Use only small letters/)
    await fill(field('Program'), 'temp.sh')
    await queueForm('SNMP')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'vrf'], value: 'mgmt' },
      { op: 'set', path: [...PATH, 'oid-enable'], value: 'ip-forward', additive: true },
      { op: 'set', path: [...PATH, 'mib', 'interface'], value: 'eth', additive: true },
      { op: 'set', path: [...PATH, 'mib', 'interface-max'], value: '50' },
      { op: 'set', path: [...PATH, 'script-extensions', 'extension-name', 'temp', 'script'], value: 'temp.sh' },
    ])
  })

  it('hides the names of communities until they are asked for', async () => {
    await open()
    expect(screen.queryByText('s3cret-name')).not.toBeInTheDocument()
    expect(row(/•• read and write 192\.0\.2\.0\/24/)).toBeInTheDocument()
    expect(row(/•• read everyone/)).toBeInTheDocument()
    await click('Show names')
    expect(screen.getByText('s3cret-name')).toBeInTheDocument()
  })

  it('adds a community without its name in the commit bar', async () => {
    await open()
    await click('Add community')
    expect(password('Community')).toHaveAttribute('type', 'password')
    expect(drawer().getByText(/^Everyone who reaches the router/)).toBeInTheDocument()
    await fill(password('Community'), 'zoo')
    expect(password('Community')).toHaveAccessibleDescription(/already exists/)
    await fill(password('Community'), 'monitoring1')
    await userEvent.type(choice('Allowed clients'), '192.0.2.5,')
    expect(drawer().queryByText(/^Everyone who reaches the router/)).not.toBeInTheDocument()
    await queueDrawer()
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'community', 'monitoring1'] },
      { op: 'set', path: [...PATH, 'community', 'monitoring1', 'client'], value: '192.0.2.5', additive: true },
    ])
    expect(usePendingChangesStore.getState().changes[0].summary).toEqual({ kind: 'new', text: 'SNMP community' })
  })

  it('changes and deletes communities', async () => {
    await open()
    await click('Edit SNMP community 1')
    await userEvent.selectOptions(drawer().getByRole('combobox', { name: 'Access' }), '')
    await queueDrawer()
    await click('Delete SNMP community 2')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...PATH, 'community', 's3cret-name', 'authorization'] },
      { op: 'delete', path: [...PATH, 'community', 'zoo'] },
    ])
  })

  it('needs a community for a trap target, and never shows it', async () => {
    await open()
    const target = (n: number) => within(screen.getByRole('group', { name: `trap target ${n}` }))
    expect(target(1).getByLabelText(/^Community/)).toHaveAttribute('type', 'password')
    expect(target(1).getByLabelText(/^Community/)).toHaveAttribute('placeholder', 'Set, leave blank to keep')
    await userEvent.click(form('SNMP').getByRole('button', { name: 'Add trap target' }))
    await fill(target(2).getByRole('textbox', { name: 'Address' }), '192.0.2.11')
    await queueForm('SNMP')
    expect(target(2).getByLabelText(/^Community/)).toHaveAccessibleDescription('Enter the community of the target.')
    await fill(target(2).getByLabelText(/^Community/), 'abc')
    await queueForm('SNMP')
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...PATH, 'trap-target', '192.0.2.11', 'community'], value: 'abc' },
    ])
  })

  // It used to keep the ID it was opened with.
  it('shows the engine ID of the router after a commit, and warns that passwords stop working', async () => {
    const queryClient = await open()
    await fill(field('Engine ID'), 'abc')
    expect(field('Engine ID')).toHaveAccessibleDescription(/even number of digits/)
    await fill(field('Engine ID'), 'abcd')
    expect(screen.getByText(/passwords of all users stop working/)).toBeInTheDocument()
    await queueForm('SNMP')
    expect(queuedOps()).toEqual([{ op: 'set', path: [...V3, 'engineid'], value: 'abcd' }])

    load({ snmp: { ...SERVICE.snmp, v3: { ...SERVICE.snmp.v3, engineid: 'ffff' } } })
    await act(async () => {
      usePendingChangesStore.setState({ changes: [] })
      await queryClient.refetchQueries()
    })
    await waitFor(() => expect(field('Engine ID')).toHaveValue('ffff'))
  })

  it('adds a view, a group and the first user in one go', async () => {
    load({ snmp: {} })
    await open()
    await clickFirst('Add view')
    await fill(field('Name'), 'all')
    expect(field('OID')).toHaveValue('1')
    await queueDrawer()

    await clickFirst('Add group')
    await fill(field('Name'), 'ops')
    await queueDrawer()
    expect(choice('View')).toHaveAccessibleDescription('Choose a view.')
    await userEvent.selectOptions(choice('View'), 'all')
    await queueDrawer()

    await clickFirst('Add user')
    await fill(field('Name'), 'bob')
    await userEvent.selectOptions(choice('Group'), 'ops')
    await queueDrawer()
    expect(password('Login password')).toHaveAccessibleDescription('Enter at least 8 characters.')
    await fill(password('Login password'), 'password1')
    await fill(password('Encryption password'), 'password2')
    await fill(drawer().getByRole('textbox', { name: 'Engine ID' }), 'abcd')
    await queueDrawer()

    expect(queuedOps()).toEqual([
      { op: 'set', path: [...V3, 'view', 'all', 'oid', '1'] },
      { op: 'set', path: [...V3, 'group', 'ops', 'view'], value: 'all' },
      { op: 'set', path: [...V3, 'engineid'], value: 'abcd' },
      { op: 'set', path: [...V3, 'user', 'bob', 'auth', 'plaintext-password'], value: 'password1' },
      { op: 'set', path: [...V3, 'user', 'bob', 'privacy', 'plaintext-password'], value: 'password2' },
      { op: 'set', path: [...V3, 'user', 'bob', 'group'], value: 'ops' },
    ])
    expect(row(/bob New ops read md5, des/)).toBeInTheDocument()
  })

  it('asks for both passwords again if the type of login changes', async () => {
    await open()
    await click('Edit SNMP user alice')
    await userEvent.selectOptions(choice('Login type'), 'sha')
    await queueDrawer()
    expect(password('Login password')).toHaveAccessibleDescription(/Enter it again/)
    expect(password('Encryption password')).toHaveAccessibleDescription(/Enter it again/)
    expect(queuedOps()).toEqual([])
    await userEvent.selectOptions(choice('Login type'), '')
    await userEvent.selectOptions(choice('Encryption type'), 'aes')
    await queueDrawer()
    expect(queuedOps()).toEqual([{ op: 'set', path: [...V3, 'user', 'alice', 'privacy', 'type'], value: 'aes' }])
  })

  it('adds a trap target of version 3', async () => {
    await open()
    await clickFirst('Add v3 trap target')
    await fill(drawer().getByRole('textbox', { name: 'Address' }), '192.0.2.12')
    await fill(password('Login password'), 'password1')
    await fill(password('Encryption password'), 'password2')
    await userEvent.selectOptions(choice('Type'), 'trap')
    await queueDrawer()
    const path = [...V3, 'trap-target', '192.0.2.12']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'auth', 'plaintext-password'], value: 'password1' },
      { op: 'set', path: [...path, 'privacy', 'plaintext-password'], value: 'password2' },
      { op: 'set', path: [...path, 'type'], value: 'trap' },
    ])
  })
})
