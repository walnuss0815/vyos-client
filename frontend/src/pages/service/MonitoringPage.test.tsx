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
  it('shows all parts with their own state', async () => {
    await open()
    expect(screen.getByRole('group', { name: 'Prometheus node exporter' })).toHaveTextContent('On')
    expect(screen.getByRole('group', { name: 'Prometheus FRR exporter' })).toHaveTextContent('Off')
    expect(screen.getByRole('group', { name: 'Zabbix agent' })).toHaveTextContent('On')
    expect(screen.getByRole('group', { name: 'Network events' })).toHaveTextContent('Off')
    expect(screen.getByRole('group', { name: 'Telegraf' })).toHaveTextContent('Off')
    expect(screen.getByRole('group', { name: 'TWAMP server' })).toHaveTextContent('Off')
    expect(form('Prometheus node exporter').getByRole('textbox', { name: 'Port' })).toHaveValue('9101')
  })

  it('warns about the missing login of an exporter only while it listens everywhere', async () => {
    await open()
    const exporter = form('Prometheus node exporter')
    expect(exporter.getByText(/There is no login: whoever reaches the port can read the values/)).toBeInTheDocument()
    await userEvent.type(exporter.getByRole('combobox', { name: 'Listen addresses' }), '192.0.2.1,')
    expect(exporter.queryByText(/There is no login: whoever reaches the port can read the values/)).not.toBeInTheDocument()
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

  it('sends to several targets with Telegraf, and needs what VyOS needs', async () => {
    load({})
    await open()
    await click('Switch on Telegraf')
    const telegraf = form('Telegraf')
    const text = (name: string) => telegraf.getByRole('textbox', { name })
    await queueForm('Telegraf')
    expect(telegraf.getByText('Choose at least one.')).toBeInTheDocument()

    await check('Prometheus')
    expect(telegraf.getByText(/It is open on all addresses of the router/)).toBeInTheDocument()
    await check('InfluxDB')
    await queueForm('Telegraf')
    expect(text('Organization')).toHaveAccessibleDescription('Enter the organization.')
    expect(telegraf.getByLabelText(/^Token/)).toHaveAccessibleDescription('Enter the token.')
    await fill(text('Address'), 'https://influx.example.com:8086')
    expect(text('Address')).toHaveAccessibleDescription('Enter the port in its own field.')
    await fill(text('Address'), 'https://influx.example.com')
    await fill(text('Organization'), 'home')
    const token = `${'a'.repeat(86)}==`
    await fill(telegraf.getByLabelText(/^Token/), token)
    await queueForm('Telegraf')
    const path = [...PATH, 'telegraf']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'prometheus-client'] },
      { op: 'set', path: [...path, 'influxdb', 'url'], value: 'https://influx.example.com' },
      { op: 'set', path: [...path, 'influxdb', 'authentication', 'organization'], value: 'home' },
      { op: 'set', path: [...path, 'influxdb', 'authentication', 'token'], value: token },
    ])
  })

  it('removes a target of Telegraf, and gives it back with its settings', async () => {
    load({ monitoring: { telegraf: { loki: { url: 'http://192.0.2.30' }, 'prometheus-client': {} } } })
    await open()
    await check('Loki')
    expect(screen.queryByRole('group', { name: 'Loki' })).not.toBeInTheDocument()
    await check('Loki')
    expect(within(screen.getByRole('group', { name: 'Loki' })).getByRole('textbox', { name: 'Address' })).toHaveValue(
      'http://192.0.2.30',
    )
    await check('Loki')
    await queueForm('Telegraf')
    expect(queuedOps()).toEqual([{ op: 'delete', path: [...PATH, 'telegraf', 'loki'] }])
  })

  it('says why the values of the FRR exporter would be rejected', async () => {
    load({ monitoring: { telegraf: { 'frr-metrics': {}, 'prometheus-client': {} } } })
    await open()
    expect(screen.getByText('VyOS will reject the next commit')).toBeInTheDocument()
    await click('Switch on Prometheus FRR exporter')
    expect(screen.queryByText('VyOS will reject the next commit')).not.toBeInTheDocument()
  })

  it('needs different names for all checks of the Blackbox exporter', async () => {
    load({ monitoring: { prometheus: { 'blackbox-exporter': { modules: { icmp: { name: { ping: {} } } } } } } })
    await open()
    expect(screen.getByText(/whoever reaches the port can have the router check any host/)).toBeInTheDocument()
    await click('Add DNS check')
    const probe = within(screen.getByRole('group', { name: 'DNS check 1' }))
    await fill(probe.getByRole('textbox', { name: 'Name' }), 'ping')
    expect(probe.getByRole('textbox', { name: 'Name' })).toHaveAccessibleDescription('Already in the list. Enter another one.')
    await fill(probe.getByRole('textbox', { name: 'Name' }), 'dns')
    await fill(probe.getByRole('textbox', { name: 'Ask for' }), 'example.com')
    await queueForm('Prometheus Blackbox exporter')
    const path = [...PATH, 'prometheus', 'blackbox-exporter', 'modules', 'dns', 'name', 'dns']
    expect(queuedOps()).toEqual([
      { op: 'set', path: [...path, 'ip-protocol-fallback'] },
      { op: 'set', path: [...path, 'query-name'], value: 'example.com' },
      { op: 'set', path: [...path, 'query-type'], value: 'A' },
    ])
  })

  it('switches a server for measurements on', async () => {
    load({})
    await open()
    await click('Switch on TWAMP server')
    expect(form('TWAMP server').getByText(/whoever reaches it can start measurements/)).toBeInTheDocument()
    expect(screen.getByLabelText(/measures delay and lost packets to this router and back/)).toBeInTheDocument()
    expect(queuedOps()).toEqual([{ op: 'set', path: ['service', 'sla', 'twamp-server'] }])
  })
})
