import { Anchor } from '@mantine/core'
import { Link } from 'react-router-dom'
import DataTable, { type Column } from '../../components/DataTable'
import LoadState from '../../components/LoadState'
import { ServiceState } from '../../components/ServiceSwitch'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child, childEntries } from '../../lib/configTree'
import type { QueuedStatus } from '../../lib/queuedRows'
import { compareNames, compareNumbers } from '../../lib/sortable'

interface Service {
  area: string
  name: string
  /** Below /service. After a #, the ServiceSwitch to scroll to. */
  to: string
  service: { enabled: boolean; disabled?: boolean; queued?: QueuedStatus }
  /** Such as "2 networks". */
  entries?: string
}

type Row = Service & { index: number; queued?: QueuedStatus }

/** For sorting: on, paused, off. */
const rank = ({ service: { enabled, disabled } }: Row) => (enabled ? Number(disabled ?? false) : 2)

const columns: Column<Row>[] = [
  { label: 'Area', render: ({ area }) => area, compare: (a, b) => compareNumbers(a.index, b.index), fixed: true },
  {
    label: 'Service',
    render: ({ name, to }) => (
      <Anchor component={Link} to={`/service/${to}`} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareNames(a.name, b.name),
  },
  {
    label: 'State',
    render: ({ service: { enabled, disabled } }) => <ServiceState enabled={enabled} paused={disabled} />,
    compare: (a, b) => compareNumbers(rank(a), rank(b)) || compareNumbers(a.index, b.index),
  },
  { label: 'Entries', render: ({ entries }) => entries },
]

export default function ServicesPage() {
  const config = useServiceConfig()
  const { monitoring, loaded, isError } = config
  const { tree } = useQueuedConfig('service').node((tree) => ({ tree }), ['service'])

  /** How many entries the list at `path` has, such as "2 networks". */
  function count(kind: string, ...path: string[]) {
    const n = childEntries(path.slice(0, -1).reduce(child, tree), path[path.length - 1]).length
    return n > 0 ? `${n} ${kind}${n === 1 ? '' : 's'}` : undefined
  }

  // In the order of the table. Within an area, the names are sorted.
  const services: Service[] = [
    { area: 'Addresses', name: 'DHCP relay', to: 'dhcp-relay', service: config.dhcpRelay },
    {
      area: 'Addresses',
      name: 'DHCP server',
      to: 'dhcp-server',
      service: config.dhcpServer,
      entries: count('network', 'dhcp-server', 'shared-network-name'),
    },
    { area: 'Addresses', name: 'DHCPv6 relay', to: 'dhcp-relay#dhcpv6-relay', service: config.dhcpv6Relay },
    {
      area: 'Addresses',
      name: 'DHCPv6 server',
      to: 'dhcpv6-server',
      service: config.dhcpv6Server,
      entries: count('network', 'dhcpv6-server', 'shared-network-name'),
    },
    {
      area: 'Addresses',
      name: 'NDP proxy',
      to: 'ndp-proxy',
      service: config.ndpProxy,
      entries: count('interface', 'ndp-proxy', 'interface'),
    },
    {
      area: 'Addresses',
      name: 'Router advertisements',
      to: 'router-advert',
      service: config.routerAdvert,
      entries: count('interface', 'router-advert', 'interface'),
    },
    { area: 'Names', name: 'DNS forwarding', to: 'dns-forwarding', service: config.dnsForwarding },
    {
      area: 'Names',
      name: 'Dynamic DNS',
      to: 'dns-dynamic',
      service: config.dnsDynamic,
      entries: count('update', 'dns', 'dynamic', 'name'),
    },
    { area: 'Names', name: 'mDNS repeater', to: 'mdns', service: config.mdnsRepeater },
    {
      area: 'Access',
      name: 'Console server',
      to: 'console-server',
      service: config.consoleServer,
      entries: count('device', 'console-server', 'device'),
    },
    { area: 'Access', name: 'HTTPS API', to: 'https', service: config.https },
    { area: 'Access', name: 'SSH', to: 'ssh', service: config.ssh },
    { area: 'Monitoring', name: 'LLDP', to: 'lldp', service: config.lldp },
    {
      area: 'Monitoring',
      name: 'Network events',
      to: 'monitoring#network-event',
      service: monitoring.networkEvent,
    },
    {
      area: 'Monitoring',
      name: 'Prometheus FRR exporter',
      to: 'monitoring#frr-exporter',
      service: monitoring.frrExporter,
    },
    { area: 'Monitoring', name: 'Prometheus node exporter', to: 'monitoring', service: monitoring.nodeExporter },
    { area: 'Monitoring', name: 'SNMP', to: 'snmp', service: config.snmp },
    { area: 'Monitoring', name: 'Zabbix agent', to: 'monitoring#zabbix-agent', service: monitoring.zabbixAgent },
    {
      area: 'Other',
      name: 'Broadcast relay',
      to: 'broadcast-relay',
      service: config.broadcastRelay,
      entries: count('relay', 'broadcast-relay', 'id'),
    },
    {
      area: 'Other',
      name: 'Event handler',
      to: 'event-handler',
      service: config.eventHandler,
      entries: count('event', 'event-handler', 'event'),
    },
    { area: 'Other', name: 'NTP', to: 'ntp', service: config.ntp, entries: count('server', 'ntp', 'server') },
    { area: 'Other', name: 'TFTP server', to: 'tftp', service: config.tftp },
  ]

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <DataTable
        rows={services.map((row, index) => ({ ...row, index, queued: row.service.queued }))}
        rowKey={(row) => row.name}
        columns={columns}
        sortedBy="Area"
        empty=""
      />
    </LoadState>
  )
}
