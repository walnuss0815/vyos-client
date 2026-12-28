import { matchPath, useLocation } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'

const pages = [
  { to: '/service/ntp', title: 'NTP' },
  { to: '/service/ssh', title: 'SSH' },
  { to: '/service/https', title: 'HTTPS API' },
  {
    to: '/service/dhcp-server',
    title: 'DHCP server',
    tabs: [
      { to: '/service/dhcp-server/networks', label: 'Networks' },
      { to: '/service/dhcp-server/leases', label: 'Leases' },
    ],
  },
  { to: '/service/dhcp-relay', title: 'DHCP relay' },
  { to: '/service/dns-forwarding', title: 'DNS forwarding' },
  { to: '/service/dns-dynamic', title: 'Dynamic DNS' },
  { to: '/service/router-advert', title: 'Router advertisements' },
  {
    to: '/service/dhcpv6-server',
    title: 'DHCPv6 server',
    tabs: [
      { to: '/service/dhcpv6-server/networks', label: 'Networks' },
      { to: '/service/dhcpv6-server/leases', label: 'Leases' },
    ],
  },
  { to: '/service/snmp', title: 'SNMP' },
  { to: '/service/tftp', title: 'TFTP server' },
  { to: '/service/broadcast-relay', title: 'Broadcast relay' },
  { to: '/service/mdns', title: 'mDNS repeater' },
  { to: '/service/lldp', title: 'LLDP' },
  { to: '/service/ndp-proxy', title: 'NDP proxy' },
  { to: '/service/event-handler', title: 'Event handler' },
  { to: '/service/console-server', title: 'Console server' },
  { to: '/service/monitoring', title: 'Monitoring' },
]

/** The frame of the list of services, and of each service in it. */
export default function ServiceLayout() {
  const { pathname } = useLocation()
  const page = pages.find(({ to }) => matchPath({ path: to, end: false }, pathname))
  if (!page) return <AreaLayout title="Service" />
  return <AreaLayout title={page.title} tabs={page.tabs} back={{ to: '/service', label: 'All services' }} />
}
