import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import UsageList, { type UsageRow } from '../../components/UsageList'
import { usePageExists } from '../../hooks/usePageExists'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child, childEntries } from '../../lib/configTree'
import { countOf } from '../../lib/countOf'
import { vrfPath } from '../../lib/interfaceParse'
import { parseVrfDhcpServers } from '../../lib/serviceDhcpServerForm'

export default function ServicesPage() {
  const config = useServiceConfig()
  const exists = usePageExists()
  const { monitoring, loaded, isError } = config
  const vrfs = useQueuedConfig('vrf')
  const { tree } = useQueuedConfig('service').node((tree) => ({ tree }), ['service'])

  /** How many entries the list at `path` has, such as "2 networks". */
  function count(kind: string, ...path: string[]) {
    return countOf(childEntries(path.slice(0, -1).reduce(child, tree), path[path.length - 1]).length, kind)
  }

  const serversOfVrfs = (name: string, service: 'dhcp-server' | 'dhcpv6-server') =>
    vrfs
      .rows(
        (tree) => parseVrfDhcpServers(tree, service),
        ({ vrf }) => vrfPath(vrf, 'service', service),
      )
      .map(
        ({ vrf, networks, ...server }): UsageRow => ({
          area: 'Addresses',
          name: `${name} of VRF ${vrf}`,
          to: `/service/${service}/networks?vrf=${encodeURIComponent(vrf)}`,
          state: { ...server, enabled: server.queued !== 'deleted' },
          entries: countOf(networks, 'network'),
        }),
      )

  // Within an area, the names are sorted.
  const services: UsageRow[] = [
    { area: 'Addresses', name: 'DHCP relay', to: '/service/dhcp-relay', state: config.dhcpRelay },
    {
      area: 'Addresses',
      name: 'DHCP server',
      to: '/service/dhcp-server',
      state: config.dhcpServer,
      entries: count('network', 'dhcp-server', 'shared-network-name'),
    },
    ...serversOfVrfs('DHCP server', 'dhcp-server'),
    { area: 'Addresses', name: 'DHCPv6 relay', to: '/service/dhcp-relay#dhcpv6-relay', state: config.dhcpv6Relay },
    {
      area: 'Addresses',
      name: 'DHCPv6 server',
      to: '/service/dhcpv6-server',
      state: config.dhcpv6Server,
      entries: count('network', 'dhcpv6-server', 'shared-network-name'),
    },
    ...serversOfVrfs('DHCPv6 server', 'dhcpv6-server'),
    {
      area: 'Addresses',
      name: 'NDP proxy',
      to: '/service/ndp-proxy',
      state: config.ndpProxy,
      entries: count('interface', 'ndp-proxy', 'interface'),
    },
    {
      area: 'Addresses',
      name: 'Router advertisements',
      to: '/service/router-advert',
      state: config.routerAdvert,
      entries: count('interface', 'router-advert', 'interface'),
    },
    {
      area: 'Names',
      name: 'DNS forwarding',
      to: '/service/dns-forwarding',
      state: config.dnsForwarding,
      entries: count('own domain', 'dns', 'forwarding', 'authoritative-domain'),
    },
    {
      area: 'Names',
      name: 'Dynamic DNS',
      to: '/service/dns-dynamic',
      state: config.dnsDynamic,
      entries: count('update', 'dns', 'dynamic', 'name'),
    },
    { area: 'Names', name: 'mDNS repeater', to: '/service/mdns', state: config.mdnsRepeater },
    {
      area: 'Access',
      name: 'Console server',
      to: '/service/console-server',
      state: config.consoleServer,
      entries: count('device', 'console-server', 'device'),
    },
    { area: 'Access', name: 'HTTPS API', to: '/service/https', state: config.https },
    {
      area: 'Access',
      name: 'IPoE server',
      to: '/service/ipoe-server',
      state: config.ipoeServer,
      entries: count('interface', 'ipoe-server', 'interface'),
    },
    {
      area: 'Access',
      name: 'PPPoE server',
      to: '/service/pppoe-server',
      state: config.pppoeServer,
      entries: count('interface', 'pppoe-server', 'interface'),
    },
    { area: 'Access', name: 'SSH', to: '/service/ssh', state: config.ssh },
    { area: 'Monitoring', name: 'LLDP', to: '/service/lldp', state: config.lldp },
    {
      area: 'Monitoring',
      name: 'Network events',
      to: '/service/monitoring#network-event',
      state: monitoring.networkEvent,
    },
    {
      area: 'Monitoring',
      name: 'OWAMP server',
      to: '/service/monitoring#owamp-server',
      state: monitoring.owampServer,
    },
    {
      area: 'Monitoring',
      name: 'Prometheus Blackbox exporter',
      to: '/service/monitoring#blackbox-exporter',
      state: monitoring.blackbox,
      entries: countOf(monitoring.blackbox.pings.length + monitoring.blackbox.dns.length, 'check'),
    },
    {
      area: 'Monitoring',
      name: 'Prometheus FRR exporter',
      to: '/service/monitoring#frr-exporter',
      state: monitoring.frrExporter,
    },
    { area: 'Monitoring', name: 'Prometheus node exporter', to: '/service/monitoring', state: monitoring.nodeExporter },
    { area: 'Monitoring', name: 'SNMP', to: '/service/snmp', state: config.snmp },
    {
      area: 'Monitoring',
      name: 'Suricata',
      to: '/service/suricata',
      state: config.suricata,
      entries: countOf(config.suricata.interfaces.length, 'interface'),
    },
    { area: 'Monitoring', name: 'Telegraf', to: '/service/monitoring#telegraf', state: monitoring.telegraf },
    {
      area: 'Monitoring',
      name: 'TWAMP server',
      to: '/service/monitoring#twamp-server',
      state: monitoring.twampServer,
    },
    { area: 'Monitoring', name: 'Zabbix agent', to: '/service/monitoring#zabbix-agent', state: monitoring.zabbixAgent },
    {
      area: 'Other',
      name: 'Broadcast relay',
      to: '/service/broadcast-relay',
      state: config.broadcastRelay,
      entries: count('relay', 'broadcast-relay', 'id'),
    },
    {
      area: 'Other',
      name: 'Config sync',
      to: '/service/config-sync',
      state: config.configSync,
    },
    {
      area: 'Other',
      name: 'Event handler',
      to: '/service/event-handler',
      state: config.eventHandler,
      entries: count('event', 'event-handler', 'event'),
    },
    { area: 'Other', name: 'NTP', to: '/service/ntp', state: config.ntp, entries: count('server', 'ntp', 'server') },
    {
      area: 'Other',
      name: 'Stunnel',
      to: '/service/stunnel',
      state: config.stunnel,
      entries: countOf(
        childEntries(child(tree, 'stunnel'), 'server').length + childEntries(child(tree, 'stunnel'), 'client').length,
        'connection',
      ),
    },
    { area: 'Other', name: 'TFTP server', to: '/service/tftp', state: config.tftp },
    {
      area: 'Other',
      name: 'Web proxy',
      to: '/service/webproxy',
      state: config.webproxy,
      entries: config.urlFilter.enabled && !config.urlFilter.disabled ? 'with URL filter' : undefined,
    },
  ]

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      {vrfs.isError && !isError && <LoadError>Failed to load the VRFs, so their DHCP and DHCPv6 servers are missing here.</LoadError>}
      <UsageList kind="Service" rows={services.filter(({ to }) => exists(to))} />
    </LoadState>
  )
}
