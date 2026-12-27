import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import MonitoringPage from './MonitoringPage'

const SERVICE = {
  monitoring: {
    prometheus: { 'node-exporter': { port: '9101' } },
    'zabbix-agent': {
      server: '192.0.2.10',
      authentication: { mode: 'pre-shared-secret', psk: { id: 'router', secret: 'hidden' } },
    },
  },
}
const PATH = ['service', 'monitoring']

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const choice = (name: string) => screen.getByRole('combobox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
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

async function open() {
  renderWithProviders(<MonitoringPage />)
  await screen.findByRole('group', { name: 'Zabbix agent' })
}

describe('MonitoringPage', () => {
  it('shows four parts with their own state', async () => {
    await open()
    expect(screen.getByRole('group', { name: 'Prometheus node exporter' })).toHaveTextContent('On')
    expect(screen.getByRole('group', { name: 'Prometheus FRR exporter' })).toHaveTextContent('Off')
    expect(screen.getByRole('group', { name: 'Zabbix agent' })).toHaveTextContent('On')
    expect(screen.getByRole('group', { name: 'Network events' })).toHaveTextContent('Off')
    expect(form('Prometheus node exporter').getByRole('textbox', { name: 'Port' })).toHaveValue('9101')
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<MonitoringPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })

  it('changes the node exporter, and switches the FRR exporter and network events on', async () => {
    await open()
    await check('Also offer values from files')
    await queueForm('Prometheus node exporter')
    await click('Switch on Prometheus FRR exporter')
    await check('BGP: L2VPN')
    await queueForm('Prometheus FRR exporter')
    await click('Switch on Network events')
    await check('Routes')
    await queueForm('Network events')
    const prometheus = [...PATH, 'prometheus']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...prometheus, 'node-exporter', 'collectors', 'textfile'] },
      { op: 'set', path: [...prometheus, 'frr-exporter'] },
      { op: 'set', path: [...prometheus, 'frr-exporter', 'collector', 'bgp-l2-vpn'] },
      { op: 'set', path: [...PATH, 'network-event'] },
      { op: 'set', path: [...PATH, 'network-event', 'event', 'route'] },
    ])
  })

  it('needs a server for the Zabbix agent, and sets the mode with a key', async () => {
    load({})
    await open()
    await click('Switch on Zabbix agent')
    await fill(field('Key ID'), 'router')
    await click('Queue changes')
    expect(choice('Zabbix servers')).toHaveAccessibleDescription('Enter at least one server.')
    const key = screen.getByLabelText('Key')
    expect(key).toHaveAccessibleDescription('Enter the key, or remove its ID.')
    await fill(key, 'abc')
    expect(key).toHaveAccessibleDescription(/at least 32/)
    const secret = '0123456789abcdef0123456789abcdef'
    await fill(key, secret)
    await userEvent.type(choice('Zabbix servers'), '192.0.2.10,')
    await click('Queue changes')
    const path = [...PATH, 'zabbix-agent']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'server'], value: '192.0.2.10', additive: true },
      { op: 'set', path: [...path, 'authentication', 'mode'], value: 'pre-shared-secret' },
      { op: 'set', path: [...path, 'authentication', 'psk', 'id'], value: 'router' },
      { op: 'set', path: [...path, 'authentication', 'psk', 'secret'], value: secret },
    ])
  })

  it('removes the Zabbix key only together with its ID', async () => {
    await open()
    await click('Remove Key')
    await queueForm('Zabbix agent')
    expect(screen.getByLabelText('Key')).toHaveAccessibleDescription('Enter the key, or remove its ID.')
    await userEvent.clear(field('Key ID'))
    await queueForm('Zabbix agent')
    const path = [...PATH, 'zabbix-agent', 'authentication']
    expect(queuedOps()).toEqual([
      { op: 'delete', path: [...path, 'mode'] },
      { op: 'delete', path: [...path, 'psk', 'id'] },
      { op: 'delete', path: [...path, 'psk', 'secret'] },
    ])
  })
})
