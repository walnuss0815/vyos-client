/** The tabs of the areas, also for the search. */
export const AREA_TABS = {
  interfaces: [
    { to: '/interfaces/live', label: 'Live State' },
    { to: '/interfaces/neighbors', label: 'Neighbors' },
    { to: '/interfaces/ethernet', label: 'Ethernet' },
    { to: '/interfaces/bonding', label: 'Bonding' },
    { to: '/interfaces/bridge', label: 'Bridge' },
    { to: '/interfaces/wireguard', label: 'WireGuard' },
    { to: '/interfaces/openvpn', label: 'OpenVPN' },
    { to: '/interfaces/pppoe', label: 'PPPoE' },
    { to: '/interfaces/vrfs', label: 'VRFs' },
    { to: '/interfaces/more', label: 'More' },
  ],
  protocols: [
    { to: '/protocols/live', label: 'Live Routes' },
    { to: '/protocols/static', label: 'Static Routes' },
    { to: '/protocols/bgp', label: 'BGP' },
    { to: '/protocols/ospf', label: 'OSPF' },
    { to: '/protocols/ospfv3', label: 'OSPFv3' },
  ],
  loadBalancing: [
    { to: '/load-balancing/wan', label: 'WAN' },
    { to: '/load-balancing/haproxy', label: 'HAProxy' },
  ],
  qos: [
    { to: '/qos/policies', label: 'Policies' },
    { to: '/qos/interfaces', label: 'Interfaces' },
    { to: '/qos/match-groups', label: 'Match Groups' },
  ],
  highAvailability: [
    { to: '/high-availability/vrrp', label: 'VRRP' },
    { to: '/high-availability/virtual-servers', label: 'Virtual Servers' },
    { to: '/high-availability/conntrack-sync', label: 'Conntrack-sync' },
  ],
  firewall: [
    { to: '/firewall/zones', label: 'Zones' },
    { to: '/firewall/rulesets', label: 'Rulesets' },
    { to: '/firewall/groups', label: 'Groups' },
    { to: '/firewall/global-options', label: 'Global Options' },
    { to: '/firewall/flowtables', label: 'Flowtables' },
  ],
  nat: [
    { to: '/nat/source', label: 'Source' },
    { to: '/nat/destination', label: 'Destination' },
    { to: '/nat/static', label: 'Static' },
    { to: '/nat/nat66', label: 'NAT66' },
    { to: '/nat/nat64', label: 'NAT64' },
    { to: '/nat/translations', label: 'Translations' },
  ],
  vpn: [
    { to: '/vpn/ipsec-crypto', label: 'IPsec Crypto Groups' },
    { to: '/vpn/ipsec-site-to-site', label: 'IPsec Site-to-Site' },
    { to: '/vpn/ipsec-remote-access', label: 'IPsec Remote Access' },
    { to: '/vpn/ipsec-settings', label: 'IPsec Settings' },
    { to: '/vpn/dmvpn', label: 'DMVPN' },
    { to: '/vpn/l2tp', label: 'L2TP' },
    { to: '/vpn/pptp', label: 'PPTP' },
    { to: '/vpn/sstp', label: 'SSTP' },
    { to: '/vpn/openconnect', label: 'OpenConnect' },
    { to: '/vpn/wireguard', label: 'WireGuard' },
    { to: '/vpn/openvpn', label: 'OpenVPN' },
  ],
  policy: [
    { to: '/policy/prefix-lists', label: 'Prefix Lists' },
    { to: '/policy/lists', label: 'Lists' },
    { to: '/policy/route-maps', label: 'Route Maps' },
    { to: '/policy/local-route', label: 'Local Route' },
    { to: '/policy/routes', label: 'Policy Routes' },
  ],
  pki: [
    { to: '/pki/cas', label: 'Certificate Authorities' },
    { to: '/pki/certificates', label: 'Certificates' },
    { to: '/pki/key-material', label: 'Key Material' },
    { to: '/pki/defaults', label: 'Defaults' },
  ],
  container: [
    { to: '/container/containers', label: 'Containers' },
    { to: '/container/networks', label: 'Networks' },
    { to: '/container/registries', label: 'Registries' },
    { to: '/container/images', label: 'Images' },
  ],
  system: [
    { to: '/system/general', label: 'General' },
    { to: '/system/hardware', label: 'Hardware' },
    { to: '/system/users', label: 'Users' },
    { to: '/system/syslog', label: 'Syslog' },
    { to: '/system/history', label: 'History' },
    { to: '/system/backup', label: 'Backup' },
    { to: '/system/power', label: 'Power' },
    { to: '/system/images', label: 'Images' },
    { to: '/system/upgrades', label: 'Upgrades' },
    { to: '/system/more', label: 'More' },
  ],
  diagnostics: [
    { to: '/diagnostics/ping', label: 'Ping' },
    { to: '/diagnostics/traceroute', label: 'Traceroute' },
    { to: '/diagnostics/connections', label: 'Connections' },
    { to: '/diagnostics/processes', label: 'Processes' },
  ],
  configTree: [
    { to: '/config-tree/tree', label: 'Tree' },
    { to: '/config-tree/set-commands', label: 'Set Commands' },
    { to: '/config-tree/import', label: 'Import' },
  ],
}

/** The pages below the tab "More" of an area, also for the search. */
export const MORE_PAGES = {
  interfaces: [
    { to: '/interfaces/more/tunnels', title: 'Tunnels' },
    { to: '/interfaces/more/vti', title: 'VTI' },
    { to: '/interfaces/more/dummy', title: 'Dummy' },
    { to: '/interfaces/more/loopback', title: 'Loopback' },
  ],
  system: [
    { to: '/system/more/tasks', title: 'Scheduled tasks' },
    { to: '/system/more/commit-archive', title: 'Commit archive' },
    { to: '/system/more/login', title: 'Login options' },
    { to: '/system/more/remote-login', title: 'RADIUS and TACACS+' },
    { to: '/system/more/options', title: 'System options' },
  ],
}

/** The pages of the services, also for the search. */
export const SERVICE_PAGES = [
  { to: '/service/ntp', title: 'NTP' },
  { to: '/service/ssh', title: 'SSH' },
  { to: '/service/https', title: 'HTTPS API' },
  {
    to: '/service/dhcp-server',
    title: 'DHCP server',
    tabs: [
      { to: '/service/dhcp-server/networks', label: 'Networks' },
      { to: '/service/dhcp-server/leases', label: 'Leases' },
      { to: '/service/dhcp-server/classes', label: 'Client classes' },
      { to: '/service/dhcp-server/dns-updates', label: 'DNS updates' },
    ],
  },
  { to: '/service/dhcp-relay', title: 'DHCP relay' },
  {
    to: '/service/dns-forwarding',
    title: 'DNS forwarding',
    tabs: [
      { to: '/service/dns-forwarding/settings', label: 'Settings' },
      { to: '/service/dns-forwarding/records', label: 'Own records' },
    ],
  },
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
