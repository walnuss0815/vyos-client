import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { renderWithProviders } from '../../test/testUtils'
import ServicesPage from './ServicesPage'

const SERVICE = {
  // Empty nodes: these two run with their default settings.
  ssh: {},
  lldp: {},
  ntp: { server: { '192.0.2.1': {} } },
  'dhcp-server': { 'shared-network-name': { LAN: {}, GUESTS: {} } },
  'dhcpv6-relay': { disable: {} },
  mdns: { repeater: { disable: {} } },
  dns: { dynamic: { interval: '600' } },
  // Without an entry, these do nothing.
  'console-server': {},
  'router-advert': {},
  'event-handler': {},
  stunnel: { log: { level: 'info' } },
  webproxy: { 'listen-address': { '192.0.2.1': {} }, 'url-filtering': { squidguard: {} } },
  'ndp-proxy': { 'route-refresh': '20000' },
  monitoring: { 'zabbix-agent': { server: '192.0.2.10' }, prometheus: { 'frr-exporter': {} } },
}

const row = (name: string) => screen.getByRole('link', { name }).closest('tr')!
const names = () => screen.getAllByRole('link').map((link) => link.textContent)

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SERVICE })))
})

async function open() {
  renderWithProviders(<ServicesPage />)
  await screen.findByRole('link', { name: 'SSH' })
}

describe('ServicesPage', () => {
  it('has a row for the DHCP and DHCPv6 server of each VRF', async () => {
    const vrf = { name: { red: { service: { 'dhcp-server': { disable: {}, 'shared-network-name': { CAMS: {} } }, 'dhcpv6-server': {} } }, blue: {} } }
    server.use(
      http.get('/api/config/tree', ({ request }) => {
        const isVrf = new URL(request.url).searchParams.get('path') === 'vrf'
        return HttpResponse.json({ data: isVrf ? vrf : { ssh: {} } })
      }),
    )
    await open()
    const link = await screen.findByRole('link', { name: 'DHCP server of VRF red' })
    expect(link).toHaveAttribute('href', '/service/dhcp-server/networks?vrf=red')
    expect(row('DHCP server of VRF red')).toHaveTextContent(/Paused1 network$/)
    expect(within(row('DHCP server')).getByText('Off')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'DHCPv6 server of VRF red' })).toHaveAttribute('href', '/service/dhcpv6-server/networks?vrf=red')
    expect(within(row('DHCPv6 server of VRF red')).getByText('On')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /VRF blue/ })).not.toBeInTheDocument()
  })

  it('says if the servers in VRFs are not known', async () => {
    server.use(
      http.get('/api/config/tree', ({ request }) =>
        new URL(request.url).searchParams.get('path') === 'vrf'
          ? HttpResponse.json({ error: 'unreachable' }, { status: 502 })
          : HttpResponse.json({ data: SERVICE }),
      ),
    )
    await open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to load the VRFs')
  })

  it('shows the state of every service', async () => {
    await open()
    const states = Object.fromEntries(
      names().map((name) => [name, within(row(name!)).getByText(/^(On|Off|Paused)$/).textContent]),
    )
    expect(states).toEqual({
      'DHCP relay': 'Off',
      'DHCP server': 'On',
      'DHCPv6 relay': 'Paused',
      'DHCPv6 server': 'Off',
      'NDP proxy': 'Off',
      'Router advertisements': 'Off',
      'DNS forwarding': 'Off',
      'Dynamic DNS': 'Off',
      'mDNS repeater': 'Paused',
      'Console server': 'Off',
      'HTTPS API': 'Off',
      'IPoE server': 'Off',
      SSH: 'On',
      LLDP: 'On',
      'Network events': 'Off',
      'OWAMP server': 'Off',
      'PPPoE server': 'Off',
      'Prometheus Blackbox exporter': 'Off',
      'Prometheus FRR exporter': 'On',
      'Prometheus node exporter': 'Off',
      SNMP: 'Off',
      Suricata: 'Off',
      Telegraf: 'Off',
      'TWAMP server': 'Off',
      'Zabbix agent': 'On',
      'Broadcast relay': 'Off',
      'Config sync': 'Off',
      'Event handler': 'Off',
      NTP: 'On',
      Stunnel: 'Off',
      'TFTP server': 'Off',
      'Web proxy': 'On',
    })
    expect(row('DHCP server')).toHaveTextContent('2 networks')
    expect(row('NTP')).toHaveTextContent('1 server')
    expect(row('Web proxy')).toHaveTextContent('with URL filter')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('sorts by area, name or state', async () => {
    await open()
    expect(names().slice(0, 3)).toEqual(['DHCP relay', 'DHCP server', 'DHCPv6 relay'])
    await userEvent.click(screen.getByRole('button', { name: 'Service' }))
    expect(names().slice(0, 3)).toEqual(['Broadcast relay', 'Config sync', 'Console server'])
    await userEvent.click(screen.getByRole('button', { name: 'State' }))
    expect(names().slice(0, 7)).toEqual([
      'DHCP server',
      'SSH',
      'LLDP',
      'Prometheus FRR exporter',
      'Zabbix agent',
      'NTP',
      'Web proxy',
    ])
  })

  it('links to the page, and to the part of it if it has several services', async () => {
    await open()
    expect(screen.getByRole('link', { name: 'DHCP server' })).toHaveAttribute('href', '/service/dhcp-server')
    expect(screen.getByRole('link', { name: 'Zabbix agent' })).toHaveAttribute(
      'href',
      '/service/monitoring#zabbix-agent',
    )
  })

  it('marks what is queued', async () => {
    queueChanges([{ op: 'set', path: ['service', 'dhcp-server', 'disable'] }], { kind: 'changed', text: '' })
    queueChanges([{ op: 'delete', path: ['service', 'lldp'] }], { kind: 'deleted', text: '' })
    queueChanges([{ op: 'set', path: ['service', 'snmp', 'contact'], value: 'me' }], { kind: 'new', text: '' })
    await open()
    expect(row('DHCP server')).toHaveTextContent('ChangedPaused2 networks')
    expect(row('LLDP')).toHaveTextContent('To be deletedOff')
    expect(row('SNMP')).toHaveTextContent('NewOn')
  })

  it('shows an error message when the query fails', async () => {
    server.use(http.get('/api/config/tree', () => HttpResponse.json({ error: 'unreachable' }, { status: 502 })))
    renderWithProviders(<ServicesPage />)
    expect(await screen.findByText(/failed to load service configuration/i)).toBeInTheDocument()
  })
})
