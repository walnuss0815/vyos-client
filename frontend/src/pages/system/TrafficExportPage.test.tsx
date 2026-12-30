import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import TrafficExportPage from './TrafficExportPage'

const SFLOW = { interface: ['eth0', 'eth1'], server: { '192.0.2.10': {} } }

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const form = (name: string) => within(screen.getByRole('form', { name: `${name} settings` }))

async function open(version: string) {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(
    http.get('/api/system/info', () => HttpResponse.json({ hostname: 'r1', version })),
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'system' ? { sflow: SFLOW } : {} }),
    ),
  )
  renderWithProviders(<TrafficExportPage />)
  await screen.findByRole('form', { name: 'sFlow settings' })
}

it('offers version 5 of NetFlow only where it works', async () => {
  await open('2026.02')
  await userEvent.click(screen.getByRole('button', { name: 'Switch on NetFlow' }))
  const version = form('NetFlow').getByRole('combobox', { name: 'Version' })
  await waitFor(() => expect(within(version).queryByRole('option', { name: /^5/ })).not.toBeInTheDocument())
  expect(within(version).getByRole('option', { name: '9' })).toBeInTheDocument()
})

it('switches NetFlow on with a collector and an interface', async () => {
  await open('2026.11')
  await userEvent.click(screen.getByRole('button', { name: 'Switch on NetFlow' }))
  const netflow = form('NetFlow')
  await userEvent.click(netflow.getByRole('button', { name: 'Queue changes' }))
  expect(netflow.getByText('Add at least one collector.')).toBeInTheDocument()
  expect(netflow.getByText('Add at least one interface.')).toBeInTheDocument()

  await userEvent.click(netflow.getByRole('button', { name: 'Add NetFlow collector' }))
  await fill(netflow.getByRole('textbox', { name: 'Address' }), '192.0.2.10')
  const source = netflow.getByRole('textbox', { name: 'Source address' })
  await fill(source, '2001:db8::1')
  expect(source).toHaveAccessibleDescription('Enter an IPv4 address.')
  await fill(source, '')
  await userEvent.type(netflow.getByRole('combobox', { name: 'Interfaces' }), 'eth0{Enter}')
  await userEvent.click(netflow.getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toEqual([
    { op: 'set', path: ['system', 'flow-accounting', 'netflow', 'interface'], value: 'eth0', additive: true },
    { op: 'set', path: ['system', 'flow-accounting', 'netflow', 'server', '192.0.2.10'] },
  ])
})

it('rejects an engine ID that the version of NetFlow does not take', async () => {
  await open('2026.11')
  await userEvent.click(screen.getByRole('button', { name: 'Switch on NetFlow' }))
  const netflow = form('NetFlow')
  await userEvent.click(netflow.getByRole('button', { name: 'Timing, memory and VRF' }))
  const id = netflow.getByRole('textbox', { name: 'ID of this router (engine ID)' })
  await fill(id, '1:2')
  expect(id).toHaveAccessibleDescription(/Enter a number/)
  await fill(id, '7')
  expect(id).not.toHaveAccessibleDescription(/./)
  await userEvent.selectOptions(netflow.getByRole('combobox', { name: 'Version' }), '5')
  expect(id).toHaveAccessibleDescription("VyOS can't use an ID with version 5.")
})

it('changes and removes sFlow', async () => {
  await open('2026.11')
  await fill(form('sFlow').getByRole('textbox', { name: 'Send counters every (seconds)' }), '10')
  await userEvent.click(form('sFlow').getByRole('button', { name: 'Queue changes' }))
  expect(queuedOps()).toEqual([{ op: 'set', path: ['system', 'sflow', 'polling'], value: '10' }])
  await userEvent.click(screen.getByRole('button', { name: 'Remove sFlow' }))
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
  expect(queuedOps().at(-1)).toEqual({ op: 'delete', path: ['system', 'sflow'] })
})
