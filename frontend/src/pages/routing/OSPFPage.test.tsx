import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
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
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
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
  await userEvent.click(await screen.findByRole('button', { name: button }))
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
    expect(cells('Redistribution')).toEqual([['static', 'default', '1']])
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

  it('removes OSPF only after a confirmation', async () => {
    renderWithProviders(<OSPFPage />)
    await userEvent.click(await screen.findByRole('button', { name: 'Remove OSPF' }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove' }))
    expect(queuedOps()).toEqual([{ op: 'delete', path: path() }])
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
