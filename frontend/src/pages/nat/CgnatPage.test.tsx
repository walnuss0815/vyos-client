import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it } from 'vitest'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import {
  cells,
  check,
  choice,
  click,
  entry,
  field,
  openDrawer,
  queuedOps,
  queueDrawer,
  resetQueue,
} from '../vpn/vpnTestUtils'
import CgnatPage from './CgnatPage'

const CGNAT = {
  pool: {
    external: { ext: { range: { '192.0.2.0/29': {} } } },
    internal: { home: { range: '100.64.0.0/24' } },
  },
  rule: { 10: { source: { pool: 'home' }, translation: { pool: 'ext' } } },
}
const cgnat = (...rest: string[]) => ['nat', 'cgnat', ...rest]

const loadNat = (nat: unknown) =>
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'nat' ? nat : {} }),
    ),
  )

beforeEach(() => {
  resetQueue()
  loadNat({ cgnat: CGNAT })
})

it('is switched on with both pools and a rule, if they fit', async () => {
  loadNat({})
  renderWithProviders(<CgnatPage />)
  await openDrawer('Switch on CGNAT')
  await queueDrawer()
  expect(screen.getAllByText('Enter at least one network or range.')).toHaveLength(2)
  await userEvent.type(choice('Addresses of the customers'), '100.64.0.0/24{Enter}')
  await userEvent.type(choice('Public addresses'), '192.0.2.1/32{Enter}')
  expect(screen.getByText('Too many customers: 256 need 8 public addresses, and there is 1.')).toBeInTheDocument()
  await queueDrawer()
  expect(queuedOps()).toEqual([])
  await fill(field('Ports for each customer'), '252')
  expect(screen.getByText('Room for 256 customers: 256 on the address')).toBeInTheDocument()
  await queueDrawer()
  expect(queuedOps()).toEqual([
    { op: 'set', path: cgnat('pool', 'internal', 'customers', 'range'), value: '100.64.0.0/24', additive: true },
    { op: 'set', path: cgnat('pool', 'external', 'public', 'range', '192.0.2.1/32') },
    { op: 'set', path: cgnat('pool', 'external', 'public', 'per-user-limit', 'port'), value: '252' },
    { op: 'set', path: cgnat('rule', '10', 'source', 'pool'), value: 'customers' },
    { op: 'set', path: cgnat('rule', '10', 'translation', 'pool'), value: 'public' },
  ])
  expect(screen.queryByText(/vyos will reject/i)).not.toBeInTheDocument()
})

it('shows what follows from the numbers', async () => {
  renderWithProviders(<CgnatPage />)
  await screen.findByText('256 customers, room for 256')
  expect(cells('Customer pools')).toEqual([['home', '100.64.0.0/24', '256']])
  expect(cells('Public pools')).toEqual([['ext', '192.0.2.0/29', '1024-65535', '2000 ports', '256 customers']])
  expect(screen.getByRole('button', { name: /^For providers: many customers share/ })).toBeInTheDocument()
})

it('changes a pool, and says when it gets too small', async () => {
  renderWithProviders(<CgnatPage />)
  await openDrawer('Edit CGNAT public pool ext')
  await fill(field('Ports to give out'), '80')
  expect(screen.getByText('Enter a range like 1024-65535.')).toBeInTheDocument()
  await fill(field('Ports to give out'), '1024-33023')
  await click('Add range')
  await fill(entry('range 2').getByRole('textbox', { name: 'Network or range' }), '192.0.2.9')
  expect(screen.getByText('Use 192.0.2.9/32 for a single address.')).toBeInTheDocument()
  await fill(entry('range 2').getByRole('textbox', { name: 'Network or range' }), '192.0.2.9/32')
  await fill(entry('range 2').getByRole('textbox', { name: 'Order' }), '1')
  expect(screen.getByText('Room for 144 customers: 16 on each of 9 addresses')).toBeInTheDocument()
  await queueDrawer()
  expect(queuedOps()).toEqual([
    { op: 'set', path: cgnat('pool', 'external', 'ext', 'range', '192.0.2.9/32', 'seq'), value: '1' },
    { op: 'set', path: cgnat('pool', 'external', 'ext', 'external-port-range'), value: '1024-33023' },
  ])
  expect(
    screen.getByText('Rule 10: Too many customers: 256 need 16 public addresses, and there are 9.'),
  ).toBeInTheDocument()
})

it('adds customers with a rule of their own', async () => {
  renderWithProviders(<CgnatPage />)
  await openDrawer('Add customer pool')
  await fill(field('Name'), 'guests')
  await userEvent.type(choice('Addresses of the customers'), '100.65.0.0/28{Enter}')
  await queueDrawer()
  await openDrawer('Add CGNAT rule')
  expect(field('Rule number')).toHaveValue('20')
  await userEvent.selectOptions(choice('Customers'), 'guests')
  await userEvent.selectOptions(choice('Public addresses'), 'ext')
  expect(screen.getByText('16 customers, and room for 256.')).toBeInTheDocument()
  await queueDrawer()
  expect(queuedOps()).toEqual([
    { op: 'set', path: cgnat('pool', 'internal', 'guests', 'range'), value: '100.65.0.0/28', additive: true },
    { op: 'set', path: cgnat('rule', '20', 'source', 'pool'), value: 'guests' },
    { op: 'set', path: cgnat('rule', '20', 'translation', 'pool'), value: 'ext' },
  ])
  expect(screen.getByText('Rules 10 and 20 both use pool ext. Each needs its own.')).toBeInTheDocument()
})

it('asks before a pool in use is deleted, and logs on request', async () => {
  renderWithProviders(<CgnatPage />)
  const dialog = await openDrawer('Delete CGNAT customer pool home')
  expect(dialog.getByText(/used by rule 10\. vyos rejects/i)).toBeInTheDocument()
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
  await check('Log the addresses and ports of all customers')
  await click('Queue changes')
  expect(queuedOps()).toEqual([{ op: 'set', path: cgnat('log-allocation') }])
})

it('says that deleting a pool that no rule uses cuts the customers off', async () => {
  loadNat({
    cgnat: { ...CGNAT, pool: { ...CGNAT.pool, internal: { ...CGNAT.pool.internal, spare: { range: '100.65.0.0/24' } } } },
  })
  renderWithProviders(<CgnatPage />)
  const dialog = await openDrawer('Delete CGNAT customer pool spare')
  expect(dialog.getByText('VyOS ends all connections of the customers.')).toBeInTheDocument()
  expect(dialog.queryByText(/used by rule/i)).not.toBeInTheDocument()
})

it('warns about source rules for the same customers', async () => {
  loadNat({
    cgnat: CGNAT,
    source: { rule: { 100: { 'outbound-interface': { name: 'eth0' }, translation: { address: 'masquerade' } } } },
  })
  renderWithProviders(<CgnatPage />)
  expect(await screen.findByText(/^Source rule 100 can also translate these customers/)).toHaveTextContent(
    'Exclude 100.64.0.0/24 with a rule before it',
  )
})

it('says in the form of a pool whom a change cuts off', async () => {
  renderWithProviders(<CgnatPage />)
  await openDrawer('Edit CGNAT public pool ext')
  expect(screen.getByText(/^VyOS ends all connections.*other ports/)).toBeInTheDocument()
})

it('says that a new pool cuts them off too, but not that they get other addresses', async () => {
  renderWithProviders(<CgnatPage />)
  await openDrawer('Add public pool')
  expect(screen.getByText('VyOS ends all connections of the customers.')).toBeInTheDocument()
})
