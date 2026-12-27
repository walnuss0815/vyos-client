import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/service/ntp', label: 'NTP' },
  { to: '/service/ssh', label: 'SSH' },
  { to: '/service/https', label: 'HTTPS API' },
  { to: '/service/dhcp-relay', label: 'DHCP Relay' },
  { to: '/service/dns-forwarding', label: 'DNS Forwarding' },
  { to: '/service/dns-dynamic', label: 'Dynamic DNS' },
  { to: '/service/router-advert', label: 'Router Advertisements' },
  { to: '/service/dhcpv6-server', label: 'DHCPv6 Server' },
  { to: '/service/snmp', label: 'SNMP' },
  { to: '/service/tftp', label: 'TFTP' },
  { to: '/service/broadcast-relay', label: 'Broadcast Relay' },
  { to: '/service/mdns', label: 'mDNS Repeater' },
  { to: '/service/lldp', label: 'LLDP' },
  { to: '/service/ndp-proxy', label: 'NDP Proxy' },
  { to: '/service/event-handler', label: 'Event Handler' },
  { to: '/service/console-server', label: 'Console Server' },
  { to: '/service/monitoring', label: 'Monitoring' },
]

export default function ServiceLayout() {
  return <AreaLayout title="Service" tabs={tabs} />
}
