import { screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it, vi } from 'vitest'
import type { OspfVersion } from '../../lib/ospfForm'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import OspfProcess from './OspfProcess'

const answer = (version: OspfVersion, body: object, status = 200) =>
  server.use(http.get(`/api/protocols/${version}/neighbors`, () => HttpResponse.json(body, { status })))
const load = (protocols: object) =>
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: protocols })))
const panel = async () => within(await screen.findByRole('region', { name: 'Live status' }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  load({ ospf: { area: { '0': {} } }, ospfv3: { area: { '0': {} } } })
})

it.each(['ospf', 'ospfv3'] as const)('shows the live neighbors of %s', async (version) => {
  const neighbor = { interface: 'eth1', role: 'DROther', stateFor: '1d02:33:04' }
  answer(version, {
    neighbors: [
      { ...neighbor, routerId: '192.0.2.2', state: 'Full', role: 'DR' },
      { ...neighbor, routerId: '192.0.2.3', state: '2-Way' },
      { ...neighbor, routerId: '192.0.2.4', state: '2-Way', role: 'BDR' },
      { routerId: '192.0.2.5', interface: 'eth2', state: 'ExStart' },
      { routerId: '192.0.2.5', interface: 'eth3', state: 'Surprise' },
      { routerId: '', interface: 'eth4', state: 'Attempt', role: 'DROther' },
    ],
  })
  renderWithProviders(<OspfProcess base={['protocols']} vrf="" version={version} />)
  const live = await panel()
  await live.findByText('192.0.2.2')
  const rows = live.getAllByRole('row').slice(1)
  expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
    ['not known yet', 'eth4', 'Connecting Attempt', 'DROther', ''],
    ['192.0.2.2', 'eth1', 'Full ', 'DR', '1d02:33:04'],
    ['192.0.2.3', 'eth1', '2-Way normal between two DROther routers', 'DROther', '1d02:33:04'],
    ['192.0.2.4', 'eth1', 'Connecting 2-Way', 'BDR', '1d02:33:04'],
    ['192.0.2.5', 'eth2', 'Connecting ExStart', '', ''],
    ['192.0.2.5', 'eth3', 'Unknown Surprise', '', ''],
  ])
})

it('tells no neighbors, not running and a failure apart', async () => {
  const { unmount } = renderWithProviders(<OspfProcess base={['protocols']} vrf="" version="ospf" />)
  expect(await (await panel()).findByText('No OSPF neighbors found.')).toBeInTheDocument()
  unmount()

  answer('ospfv3', { error: 'not configured' }, 404)
  const second = renderWithProviders(<OspfProcess base={['protocols']} vrf="" version="ospfv3" />)
  expect(await (await panel()).findByText('Not configured')).toBeInTheDocument()
  second.unmount()

  answer('ospfv3', { error: 'unreachable' }, 502)
  renderWithProviders(<OspfProcess base={['protocols']} vrf="" version="ospfv3" />)
  expect(await (await panel()).findByText('Failed to load the OSPFv3 neighbors.')).toBeInTheDocument()
  expect(screen.queryByText('No OSPFv3 neighbors found.')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add area' })).toBeEnabled()
})

it('has no live state before the first commit', async () => {
  const asked = vi.fn()
  server.use(http.get('/api/protocols/ospf/neighbors', () => (asked(), HttpResponse.json({ neighbors: [] }))))
  load({ static: {} })
  queueChanges([{ op: 'set', path: ['protocols', 'ospf'] }], { kind: 'new', text: 'OSPF' })
  renderWithProviders(<OspfProcess base={['protocols']} vrf="" version="ospf" />)
  await screen.findByRole('region', { name: 'Areas' })
  expect(screen.queryByRole('region', { name: 'Live status' })).not.toBeInTheDocument()
  expect(asked).not.toHaveBeenCalled()
})
