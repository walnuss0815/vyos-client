import { asArray, isRecord } from './configTree'
import { treeAddress } from './configTreeLink'
import { DNS_RECORD_TYPES } from './dnsRecordForm'
import { groupPath } from './firewallParse'
import { GROUP_TYPES, groupTypeTitle } from './firewallTypes'
import { isMaskedPath, isSensitiveLeaf, MASK_PLACEHOLDER } from './masking'
import { QOS_POLICY_TYPES } from './qosPolicyForm'
import type { SearchFact, SearchItem } from './search'
import { areaOf } from './searchPages'
import { compareNames } from './sortable'

/** Which page shows what is at a path. `*` stands for one name, and $1, $2...
 * for these names. Everything below a path belongs to its entry, unless it has
 * a row of its own. Without a page, the entry opens in the Config Tree. */
type Row = [path: string, title: string, page?: string]

const FAMILIES = [
  ['ipv4', 'IPv4'],
  ['ipv6', 'IPv6'],
]

const BGP_ROWS: Row[] = [
  ['protocols bgp', 'BGP settings', '/protocols/bgp/settings'],
  ['protocols bgp neighbor *', 'Neighbor $1', '/protocols/bgp/neighbors'],
  ['protocols bgp peer-group *', 'Peer group $1', '/protocols/bgp/peer-groups'],
  ['protocols bgp listen range *', 'Listen range $1', '/protocols/bgp/settings'],
  ['protocols bgp bmp target *', 'Monitoring station $1', '/protocols/bgp/settings'],
  ['protocols bgp interface *', 'MPLS on $1', '/protocols/bgp/settings'],
  ['protocols bgp address-family l2vpn-evpn', 'EVPN', '/protocols/bgp/networks'],
  ['protocols bgp address-family l2vpn-evpn vni *', 'EVPN network $1', '/protocols/bgp/networks'],
  ...FAMILIES.flatMap(([family, label]): Row[] => {
    const node = `protocols bgp address-family ${family}-unicast`
    return [
      [node, `${label} routes`, '/protocols/bgp/networks'],
      [`${node} network *`, 'Network $1', '/protocols/bgp/networks'],
      [`${node} aggregate-address *`, 'Summary $1', '/protocols/bgp/networks'],
      [`${node} redistribute *`, `${label} redistribution of $1`, '/protocols/bgp/networks'],
      [`${node} redistribute table *`, `${label} redistribution of table $1`, '/protocols/bgp/networks'],
      [`${node} distance`, `${label} distances`, '/protocols/bgp/settings'],
      [`${node} maximum-paths`, `${label} paths`, '/protocols/bgp/settings'],
      ...[
        ['labeled-unicast', 'Labeled'],
        ['vpn', 'VPN'],
        ['multicast', 'Multicast'],
      ].flatMap(([kind, name]): Row[] => [
        [`protocols bgp address-family ${family}-${kind} network *`, `${name} network $1`, '/protocols/bgp/networks'],
        [`protocols bgp address-family ${family}-${kind} aggregate-address *`, `${name} summary $1`, '/protocols/bgp/networks'],
      ]),
    ]
  }),
]

const networkRows = (server: string): Row[] => [
  [`service ${server}`, 'Settings', `/service/${server}/networks`],
  [`service ${server} shared-network-name *`, 'Network $1', `/service/${server}/networks/$1`],
  [
    `service ${server} shared-network-name * subnet * static-mapping *`,
    '$1 reservation $3',
    `/service/${server}/networks/$1`,
  ],
]

const DHCP_ROWS: Row[] = [
  ...networkRows('dhcp-server'),
  ['service dhcp-server high-availability', 'High availability', '/service/dhcp-server/networks'],
  ['service dhcp-server client-class *', 'Client class $1', '/service/dhcp-server/classes'],
  ['service dhcp-server dynamic-dns-update forward-domain *', 'DNS zone $1', '/service/dhcp-server/dns-updates'],
  ['service dhcp-server dynamic-dns-update reverse-domain *', 'DNS zone $1', '/service/dhcp-server/dns-updates'],
  ['service dhcp-server dynamic-dns-update tsig-key *', 'DNS update key $1', '/service/dhcp-server/dns-updates'],
]

/** The same in a VRF, whose name is then the first one. */
function inVrf([path, title, page]: Row): Row {
  const shifted = (text: string) => text.replace(/\$(\d)/g, (_, number: string) => `$${Number(number) + 1}`)
  return [
    `vrf name * ${path}`,
    `VRF $1 ${shifted(title).replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase())}`,
    `${shifted(page ?? '')}?vrf=$1`,
  ]
}

const ROWS: Row[] = [
  ...[
    ['ethernet', 'Ethernet port'],
    ['bonding', 'Bond'],
    ['bridge', 'Bridge'],
    ['pseudo-ethernet', 'Pseudo-Ethernet interface', 'more/pseudo-ethernet'],
    ['virtual-ethernet', 'Virtual Ethernet interface', 'more/virtual-ethernet'],
    ['wireless', 'Wi-Fi network', 'more/wireless'],
  ].flatMap(([type, kind, page = type]): Row[] => [
    [`interfaces ${type} *`, `${kind} $1`, `/interfaces/${page}`],
    [`interfaces ${type} * vif *`, 'VLAN $1.$2', `/interfaces/${page}`],
    [`interfaces ${type} * vif-s *`, 'VLAN $1.$2', `/interfaces/${page}`],
    [`interfaces ${type} * vif-s * vif-c *`, 'VLAN $1.$2.$3', `/interfaces/${page}`],
  ]),
  ['interfaces wireguard *', 'WireGuard $1', '/interfaces/wireguard'],
  ['interfaces wireguard * peer *', 'WireGuard peer $2 of $1', '/interfaces/wireguard'],
  ['interfaces openvpn *', 'OpenVPN $1', '/interfaces/openvpn'],
  ['interfaces openvpn * server client *', 'OpenVPN client $2 of $1', '/interfaces/openvpn'],
  ['interfaces pppoe *', 'PPPoE $1', '/interfaces/pppoe'],
  ['interfaces tunnel *', 'Tunnel $1', '/interfaces/more/tunnels'],
  ['interfaces vti *', 'VTI interface $1', '/interfaces/more/vti'],
  ['interfaces dummy *', 'Dummy interface $1', '/interfaces/more/dummy'],
  ['interfaces loopback *', 'Loopback interface $1', '/interfaces/more/loopback'],
  ['interfaces vxlan *', 'VXLAN $1', '/interfaces/more/vxlan'],
  ['interfaces geneve *', 'GENEVE $1', '/interfaces/more/geneve'],
  ['interfaces l2tpv3 *', 'L2TPv3 $1', '/interfaces/more/l2tpv3'],
  ['interfaces macsec *', 'MACsec $1', '/interfaces/more/macsec'],
  ['interfaces input *', 'Input interface $1', '/interfaces/more/input'],
  ['interfaces wwan *', 'Mobile connection $1', '/interfaces/more/wwan'],
  ['interfaces sstpc *', 'SSTP connection $1', '/interfaces/more/sstpc'],
  ['netns name *', 'Network namespace $1', '/interfaces/more/virtual-ethernet'],
  ['vrf name *', 'VRF $1', '/interfaces/vrfs'],

  ['protocols static route *', 'Static route $1', '/protocols/static'],
  ['protocols static route6 *', 'Static route $1', '/protocols/static'],
  ['protocols static table *', 'Routing table $1', '/protocols/static/$1'],
  ['protocols static table * route *', 'Table $1 route $2', '/protocols/static/$1'],
  ['protocols static table * route6 *', 'Table $1 route $2', '/protocols/static/$1'],
  ['protocols static arp interface * address *', 'Fixed ARP entry $2', '/interfaces/neighbors'],
  ['protocols static neighbor-proxy arp *', 'Neighbor proxy $1', '/interfaces/neighbors'],
  ['protocols static neighbor-proxy nd *', 'Neighbor proxy $1', '/interfaces/neighbors'],
  ['protocols bfd profile *', 'BFD profile $1', '/protocols/more/bfd'],
  ['protocols bfd peer *', 'BFD peer $1', '/protocols/more/bfd'],
  ...[
    ['rip', 'RIP'],
    ['ripng', 'RIPng'],
    ['babel', 'Babel'],
  ].flatMap(([node, label]): Row[] => [
    [`protocols ${node}`, `${label} settings`, `/protocols/more/${node}`],
    [`protocols ${node} interface *`, `${label} interface $1`, `/protocols/more/${node}`],
  ]),
  ...[
    ['', 'settings'],
    [' interface *', 'interface $1'],
    [' redistribute ipv4 *', 'IPv4 redistribution of $1'],
    [' redistribute ipv6 *', 'IPv6 redistribution of $1'],
  ].flatMap(([path, title]): Row[] => [
    [`protocols isis${path}`, `IS-IS ${title}`, '/protocols/more/isis'],
    [
      `vrf name * protocols isis${path}`,
      `VRF $1 IS-IS ${title.replace('$1', '$2')}`,
      '/protocols/more/isis?vrf=$1',
    ],
  ]),
  ['protocols openfabric', 'OpenFabric settings', '/protocols/more/openfabric'],
  ['protocols openfabric domain *', 'OpenFabric domain $1', '/protocols/more/openfabric'],
  ['protocols openfabric domain * interface *', 'OpenFabric interface $2', '/protocols/more/openfabric'],
  ['protocols rpki', 'RPKI settings', '/protocols/more/rpki'],
  ['protocols rpki cache *', 'RPKI cache $1', '/protocols/more/rpki'],
  ['vrf name * protocols rpki', 'VRF $1 RPKI settings', '/protocols/more/rpki?vrf=$1'],
  ['vrf name * protocols rpki cache *', 'VRF $1 RPKI cache $2', '/protocols/more/rpki?vrf=$1'],
  ['protocols mpls', 'MPLS settings', '/protocols/more/mpls'],
  ['protocols mpls ldp', 'LDP settings', '/protocols/more/mpls'],
  ['protocols mpls ldp interface *', 'LDP interface $1', '/protocols/more/mpls'],
  ['protocols mpls ldp neighbor *', 'LDP neighbor $1', '/protocols/more/mpls'],
  ['protocols segment-routing', 'Segment routing settings', '/protocols/more/segment-routing'],
  ['protocols segment-routing interface *', 'SRv6 interface $1', '/protocols/more/segment-routing'],
  ['protocols segment-routing srv6 locator *', 'SRv6 locator $1', '/protocols/more/segment-routing'],
  [
    'protocols segment-routing traffic-engineering segment-list *',
    'Segment list $1',
    '/protocols/more/segment-routing',
  ],
  [
    'protocols traffic-engineering interface *',
    'Traffic engineering interface $1',
    '/protocols/more/traffic-engineering',
  ],
  ['protocols traffic-engineering admin-group *', 'Admin group $1', '/protocols/more/traffic-engineering'],
  ['protocols igmp-proxy', 'IGMP proxy', '/protocols/more/igmp-proxy'],
  ['protocols igmp-proxy interface *', 'IGMP proxy interface $1', '/protocols/more/igmp-proxy'],
  ...[
    ['pim', 'PIM'],
    ['pim6', 'PIM for IPv6'],
  ].flatMap(([node, label]): Row[] => [
    [`protocols ${node}`, `${label} settings`, `/protocols/more/${node}`],
    [`protocols ${node} interface *`, `${label} interface $1`, `/protocols/more/${node}`],
    [`protocols ${node} rp address *`, `${label} rendezvous point $1`, `/protocols/more/${node}`],
  ]),
  ['protocols static mroute *', 'Static multicast route $1', '/protocols/more/pim'],
  ['protocols failover route *', 'Failover route $1', '/protocols/failover'],
  ['vrf name * protocols static route *', 'VRF $1 static route $2', '/protocols/static?vrf=$1'],
  ['vrf name * protocols static route6 *', 'VRF $1 static route $2', '/protocols/static?vrf=$1'],
  ['vrf name * protocols failover route *', 'VRF $1 failover route $2', '/protocols/failover?vrf=$1'],
  ...BGP_ROWS,
  ...BGP_ROWS.map(inVrf),
  ...[
    ['ospf', 'OSPF'],
    ['ospfv3', 'OSPFv3'],
  ].flatMap(([node, label]) =>
    [
      ['', 'settings'],
      [' area *', 'area $1'],
      [' area * virtual-link *', 'virtual link $2'],
      [' interface *', 'interface $1'],
      [' neighbor *', 'neighbor $1'],
      [' summary-address *', 'summary $1'],
      [' redistribute *', 'redistribution of $1'],
      [' redistribute table *', 'redistribution of table $1'],
    ].flatMap(([path, title]): Row[] => [
      [`protocols ${node}${path}`, `${label} ${title}`, `/protocols/${node}`],
      [
        `vrf name * protocols ${node}${path}`,
        `VRF $1 ${label} ${title.replace(/\$(\d)/, (_, n) => `$${Number(n) + 1}`)}`,
        `/protocols/${node}?vrf=$1`,
      ],
    ]),
  ),

  ['protocols nhrp tunnel *', 'DMVPN tunnel $1', '/vpn/dmvpn'],

  ['load-balancing wan interface-health *', 'Interface $1', '/load-balancing/wan'],
  ['load-balancing wan rule *', 'WAN rule $1', '/load-balancing/wan'],
  ['load-balancing haproxy service *', 'HAProxy service $1', '/load-balancing/haproxy/services/$1'],
  ['load-balancing haproxy backend *', 'HAProxy backend $1', '/load-balancing/haproxy/backends/$1'],

  ...Object.entries(QOS_POLICY_TYPES).map(([type, { classes }]): Row => [
    `qos policy ${type} *`,
    'Policy $1',
    // The others have no page of their own.
    classes ? `/qos/policies/${type}/$1` : '/qos/policies',
  ]),
  ['qos interface *', 'Interface $1', '/qos/interfaces'],
  ['qos traffic-match-group *', 'Match group $1', '/qos/match-groups'],

  ['high-availability vrrp group *', 'VRRP group $1', '/high-availability/vrrp'],
  ['high-availability vrrp sync-group *', 'Sync group $1', '/high-availability/vrrp'],
  ['high-availability virtual-server *', 'Virtual server $1', '/high-availability/virtual-servers'],
  ['service conntrack-sync', 'Conntrack-sync', '/high-availability/conntrack-sync'],

  ['firewall zone *', 'Zone $1', '/firewall/zones'],
  ['firewall flowtable *', 'Flowtable $1', '/firewall/flowtables'],
  ['firewall global-options', 'Global options', '/firewall/global-options'],
  ...GROUP_TYPES.map((type): Row => [groupPath(type, '*').join(' '), `${groupTypeTitle(type)} $1`, '/firewall/groups']),
  ...[...FAMILIES, ['bridge', 'Bridge']].flatMap(([family, label]) => [
    ...['forward', 'input', 'output', 'prerouting'].flatMap((chain): Row[] => {
      const page = `/firewall/rulesets/${family}/base/${chain}`
      const raw = `/firewall/rulesets/${family}/raw/${chain}`
      return [
        [`firewall ${family} ${chain} filter`, `${label} ruleset ${chain}`, page],
        [`firewall ${family} ${chain} filter rule *`, `${label} ${chain} rule $1`, page],
        [`firewall ${family} ${chain} raw`, `${label} raw ruleset ${chain}`, raw],
        [`firewall ${family} ${chain} raw rule *`, `${label} raw ${chain} rule $1`, raw],
      ]
    }),
    [`firewall ${family} name *`, `${label} ruleset $1`, `/firewall/rulesets/${family}/custom/$1`] satisfies Row,
    [`firewall ${family} name * rule *`, `${label} $1 rule $2`, `/firewall/rulesets/${family}/custom/$1`] satisfies Row,
  ]),

  ['nat source rule *', 'Source rule $1', '/nat/source'],
  ['nat destination rule *', 'Destination rule $1', '/nat/destination'],
  ['nat static rule *', 'Static rule $1', '/nat/static'],
  ['nat66 source rule *', 'NAT66 source rule $1', '/nat/nat66'],
  ['nat66 destination rule *', 'NAT66 destination rule $1', '/nat/nat66'],
  ['nat64 source rule *', 'NAT64 rule $1', '/nat/nat64'],
  ['nat cgnat', 'CGNAT', '/nat/cgnat'],
  ['nat cgnat rule *', 'CGNAT rule $1', '/nat/cgnat'],
  ['nat cgnat pool external *', 'CGNAT public pool $1', '/nat/cgnat'],
  ['nat cgnat pool internal *', 'CGNAT customer pool $1', '/nat/cgnat'],

  ['vpn ipsec ike-group *', 'IKE group $1', '/vpn/ipsec-crypto'],
  ['vpn ipsec esp-group *', 'ESP group $1', '/vpn/ipsec-crypto'],
  ['vpn ipsec authentication psk *', 'Pre-shared key $1', '/vpn/ipsec-crypto'],
  ['vpn ipsec authentication ppk *', 'Post-quantum key $1', '/vpn/ipsec-crypto'],
  ['vpn ipsec profile *', 'DMVPN IPsec profile $1', '/vpn/dmvpn'],
  ['vpn ipsec site-to-site peer *', 'IPsec peer $1', '/vpn/ipsec-site-to-site/$1'],
  ['vpn ipsec remote-access connection *', 'Remote access $1', '/vpn/ipsec-remote-access'],
  ['vpn ipsec remote-access pool *', 'Remote access pool $1', '/vpn/ipsec-remote-access'],
  ['vpn ipsec remote-access radius server *', 'RADIUS server $1', '/vpn/ipsec-remote-access'],
  [
    'vpn ipsec remote-access connection * authentication local-users username *',
    'Remote access user $2',
    '/vpn/ipsec-remote-access',
  ],
  ...[
    ['l2tp', 'L2TP', 'l2tp remote-access'],
    ['pptp', 'PPTP', 'pptp remote-access'],
    ['sstp', 'SSTP', 'sstp'],
    ['openconnect', 'OpenConnect', 'openconnect'],
  ].flatMap(([page, label, path]): Row[] => [
    [`vpn ${path}`, `${label} settings`, `/vpn/${page}`],
    [`vpn ${path} client-ip-pool *`, `${label} pool $1`, `/vpn/${page}`],
    [`vpn ${path} client-ipv6-pool *`, `${label} pool $1`, `/vpn/${page}`],
    [`vpn ${path} authentication local-users username *`, `${label} user $1`, `/vpn/${page}`],
    [`vpn ${path} authentication radius server *`, `${label} RADIUS server $1`, `/vpn/${page}`],
  ]),

  ...[
    ['prefix-list', 'Prefix list', 'prefix-lists'],
    ['prefix-list6', 'IPv6 prefix list', 'prefix-lists'],
    ['access-list', 'IPv4 access list', 'lists'],
    ['access-list6', 'IPv6 access list', 'lists'],
    ['as-path-list', 'AS path list', 'lists'],
    ['community-list', 'Community list', 'lists'],
    ['extcommunity-list', 'Extended community list', 'lists'],
    ['large-community-list', 'Large community list', 'lists'],
    ['route-map', 'Route map', 'route-maps'],
  ].flatMap(([node, kind, page]): Row[] => [
    [`policy ${node} *`, `${kind} $1`, `/policy/${page}`],
    [`policy ${node} * rule *`, `${kind} $1 rule $2`, `/policy/${page}`],
  ]),
  ...FAMILIES.flatMap(([family, label]): Row[] => {
    const node = family === 'ipv6' ? 'route6' : 'route'
    const page = `/policy/routes/${family}/$1`
    return [
      [`policy ${node} *`, `${label} policy route $1`, page],
      [`policy ${node} * rule *`, `${label} policy route $1 rule $2`, page],
    ]
  }),
  ['policy local-route rule *', 'IPv4 local route rule $1', '/policy/local-route'],
  ['policy local-route6 rule *', 'IPv6 local route rule $1', '/policy/local-route'],

  ['pki ca *', 'Certificate authority $1', '/pki/cas'],
  ['pki certificate *', 'Certificate $1', '/pki/certificates'],
  ['pki key-pair *', 'Key pair $1', '/pki/key-material'],
  ['pki openvpn shared-secret *', 'OpenVPN key $1', '/pki/key-material'],
  ['pki openssh *', 'OpenSSH key $1', '/pki/key-material'],
  ['pki dh *', 'DH parameters $1', '/pki/key-material'],

  ...networkRows('dhcpv6-server'),
  ...networkRows('dhcpv6-server').map(inVrf),
  ...DHCP_ROWS,
  ...DHCP_ROWS.map(inVrf),
  ['service dhcp-relay', 'DHCP relay', '/service/dhcp-relay'],
  ['service dhcpv6-relay', 'DHCPv6 relay', '/service/dhcp-relay#dhcpv6-relay'],
  ['service dns forwarding', 'Settings', '/service/dns-forwarding/settings'],
  ['service dns forwarding domain *', 'Forwarded domain $1', '/service/dns-forwarding/settings'],
  ['service dns forwarding zone-cache *', 'Loaded zone $1', '/service/dns-forwarding/settings'],
  ['service dns forwarding authoritative-domain *', 'Own domain $1', '/service/dns-forwarding/records/$1'],
  ...DNS_RECORD_TYPES.map((type): Row => [
    `service dns forwarding authoritative-domain * records ${type} *`,
    `${type.toUpperCase()} record $2.$1`,
    '/service/dns-forwarding/records/$1',
  ]),
  ['service dns dynamic name *', 'Update $1', '/service/dns-dynamic'],
  ['service router-advert interface *', 'Interface $1', '/service/router-advert/$1'],
  ['service ndp-proxy interface *', 'Interface $1', '/service/ndp-proxy'],
  ['service ntp', 'Settings', '/service/ntp'],
  ['service ntp server *', 'Server $1', '/service/ntp'],
  ['service ssh', 'Settings', '/service/ssh'],
  ['service https', 'Settings', '/service/https'],
  ['service https api keys id *', 'API key $1', '/service/https'],
  // Not its communities: their names work like passwords.
  ['service snmp', 'Settings', '/service/snmp'],
  ['service snmp v3 user *', 'User $1', '/service/snmp'],
  ['service snmp v3 group *', 'Group $1', '/service/snmp'],
  ['service snmp v3 view *', 'View $1', '/service/snmp'],
  ['service tftp-server', 'Settings', '/service/tftp'],
  ['service lldp', 'Settings', '/service/lldp'],
  ['service mdns repeater', 'Settings', '/service/mdns'],
  ['service broadcast-relay id *', 'Relay $1', '/service/broadcast-relay'],
  ['service event-handler event *', 'Event $1', '/service/event-handler'],
  ['service console-server device *', 'Device $1', '/service/console-server'],
  ['service monitoring prometheus node-exporter', 'Prometheus node exporter', '/service/monitoring#node-exporter'],
  ['service monitoring prometheus frr-exporter', 'Prometheus FRR exporter', '/service/monitoring#frr-exporter'],
  ['service monitoring prometheus blackbox-exporter', 'Prometheus Blackbox exporter', '/service/monitoring#blackbox-exporter'],
  ['service monitoring prometheus blackbox-exporter modules icmp name *', 'Ping check $1', '/service/monitoring#blackbox-exporter'],
  ['service monitoring prometheus blackbox-exporter modules dns name *', 'DNS check $1', '/service/monitoring#blackbox-exporter'],
  ['service monitoring telegraf', 'Telegraf', '/service/monitoring#telegraf'],
  ['service monitoring zabbix-agent', 'Zabbix agent', '/service/monitoring#zabbix-agent'],
  ['service sla owamp-server', 'OWAMP server', '/service/monitoring#owamp-server'],
  ['service sla twamp-server', 'TWAMP server', '/service/monitoring#twamp-server'],
  ['service suricata', 'Settings', '/service/suricata'],
  ['service config-sync', 'Settings', '/service/config-sync'],
  ['service webproxy', 'Settings', '/service/webproxy/settings'],
  ['service webproxy cache-peer *', 'Other proxy $1', '/service/webproxy/settings'],
  ['service webproxy url-filtering', 'URL filter', '/service/webproxy/url-filter'],
  ['service webproxy url-filtering squidguard rule *', 'Filter rule $1', '/service/webproxy/url-filter'],
  ['service webproxy url-filtering squidguard source-group *', 'Filter group $1', '/service/webproxy/url-filter'],
  ['service webproxy url-filtering squidguard time-period *', 'Filter time $1', '/service/webproxy/url-filter'],
  ['service stunnel server *', 'Server $1', '/service/stunnel'],
  ['service stunnel client *', 'Client $1', '/service/stunnel'],
  ...['pppoe-server', 'ipoe-server'].flatMap((server): Row[] => {
    const page = `/service/${server}`
    return [
      [`service ${server}`, 'Settings', page],
      [`service ${server} interface *`, 'Interface $1', page],
      [`service ${server} client-ip-pool *`, 'Pool $1', page],
      [`service ${server} client-ipv6-pool *`, 'Pool $1', page],
      [`service ${server} authentication radius server *`, 'RADIUS server $1', page],
    ]
  }),
  ['service pppoe-server authentication local-users username *', 'User $1', '/service/pppoe-server'],
  ['service ipoe-server authentication interface * mac *', 'Device $2 on $1', '/service/ipoe-server'],

  ['service monitoring prometheus vpp-exporter', 'Prometheus VPP exporter', '/service/monitoring#vpp-exporter'],

  ['vpp settings', 'Settings', '/system/vpp/overview'],
  ['vpp settings interface *', 'Network card $1', '/system/vpp/overview'],
  ...[
    ['bonding', 'Bond'],
    ['bridge', 'Bridge'],
    ['gre', 'GRE tunnel'],
    ['ipip', 'IPIP tunnel'],
    ['vxlan', 'VXLAN'],
    ['loopback', 'Loopback interface'],
    ['xconnect', 'Cross-connect'],
  ].flatMap(([type, kind]): Row[] => [
    [`interfaces vpp ${type} *`, `${kind} $1`, `/system/vpp/interfaces/${type}`],
    ...(['bonding', 'loopback'].includes(type)
      ? [[`interfaces vpp ${type} * vif *`, 'VLAN $1.$2', `/system/vpp/interfaces/${type}`] satisfies Row]
      : []),
  ]),
  ['vpp nat nat44', 'NAT44 settings', '/system/vpp/nat44'],
  ['vpp nat nat44 static rule *', 'NAT44 static rule $1', '/system/vpp/nat44'],
  ['vpp nat nat44 exclude rule *', 'NAT44 exclusion $1', '/system/vpp/nat44'],
  ['vpp nat cgnat', 'CGNAT settings', '/system/vpp/cgnat'],
  ['vpp nat cgnat rule *', 'CGNAT rule $1', '/system/vpp/cgnat'],
  ['vpp nat cgnat exclude rule *', 'CGNAT exclusion $1', '/system/vpp/cgnat'],
  ...[
    ['ip', 'IP'],
    ['mac', 'MAC'],
  ].flatMap(([type, label]): Row[] => [
    [`vpp acl ${type} tag-name *`, `${label} ACL $1`, '/system/vpp/acls'],
    [`vpp acl ${type} tag-name * rule *`, `${label} ACL $1 rule $2`, '/system/vpp/acls'],
    [`vpp acl ${type} interface *`, `${label} ACLs of $1`, '/system/vpp/acls'],
  ]),
  ['vpp ipfix', 'IPFIX', '/system/vpp/traffic-export'],
  ['vpp ipfix collector *', 'IPFIX collector $1', '/system/vpp/traffic-export'],
  ['vpp sflow', 'sFlow', '/system/vpp/traffic-export'],

  ['container name *', 'Container $1', '/container/containers/$1'],
  ['container network *', 'Network $1', '/container/networks'],
  ['container registry *', 'Registry $1', '/container/registries'],

  ['system host-name', 'Host name', '/system/general'],
  ['system domain-name', 'Domain name', '/system/general'],
  ['system domain-search', 'Search domains', '/system/general'],
  ['system name-server', 'DNS servers', '/system/general'],
  ['system static-host-mapping host-name *', 'Static host name $1', '/system/general'],
  ['system login user *', 'User $1', '/system/users'],
  ['system syslog local', 'Local log', '/system/syslog'],
  ['system syslog console', 'Console log', '/system/syslog'],
  ['system syslog remote *', 'Log server $1', '/system/syslog'],
  ['system task-scheduler task *', 'Scheduled task $1', '/system/more/tasks'],
  ['system config-management commit-archive', 'Commit archive', '/system/more/commit-archive'],
  ['system login banner', 'Login banners', '/system/more/login'],
  ['system login operator-group *', 'Operator group $1', '/system/more/login'],
  ['system login radius server *', 'Login RADIUS server $1', '/system/more/remote-login'],
  ['system login tacacs server *', 'Login TACACS+ server $1', '/system/more/remote-login'],
  ['system option', 'System options', '/system/more/options'],
  ['system proxy', 'Proxy of the router', '/system/more/options'],
  ['system sysctl parameter *', 'Kernel parameter $1', '/system/more/options'],
  ['system console device *', 'Serial console $1', '/system/more/options'],
  ['system watchdog', 'Watchdog', '/system/more/options'],
  ['system conntrack', 'Connection tracking', '/system/more/conntrack'],
  ...FAMILIES.flatMap(([family, label]): Row[] => [
    [`system conntrack timeout custom ${family} rule *`, `${label} timeout rule $1`, '/system/more/conntrack'],
    [`system conntrack ignore ${family} rule *`, `${label} tracking exception $1`, '/system/more/conntrack'],
  ]),
  ['system flow-accounting', 'NetFlow', '/system/more/traffic-export'],
  ['system flow-accounting netflow server *', 'NetFlow collector $1', '/system/more/traffic-export'],
  ['system sflow', 'sFlow', '/system/more/traffic-export'],
  ['system sflow server *', 'sFlow collector $1', '/system/more/traffic-export'],
  ['system ip', 'IPv4 options', '/system/more/ip'],
  ['system ip import-table *', 'Imported routing table $1', '/system/more/ip'],
  ['system ipv6', 'IPv6 options', '/system/more/ip'],
  ['system frr', 'Routing service (FRR)', '/system/more/ip'],
]

/** The pages that the search can open for an entry. */
export const entryPages = ROWS.flatMap(([, , page]) => page ?? [])

interface PathNode {
  row?: Row
  children: Map<string, PathNode>
}

const root: PathNode = { children: new Map() }
for (const row of ROWS) {
  let node = root
  for (const key of row[0].split(' ')) {
    const next = node.children.get(key) ?? { children: new Map() }
    node.children.set(key, next)
    node = next
  }
  node.row = row
}

/** The leaves with a name, a description or an address. */
const NAMING_LEAVES = new Set([
  'description',
  'full-name',
  'host-name',
  'domain-name',
  'domain-search',
  'alias',
  'address',
  'remote-address',
])

/** IPv4, IPv6 and MAC addresses, also with a prefix length or as a range. */
const isAddress = (text: string) =>
  /^!?\d{1,3}(\.\d{1,3}){3}(?![\w.])/.test(text) || /^!?[\da-f]*:[\da-f]*:[\da-f:]*(?![\w:])/i.test(text)

function rowEntry(
  [, title, page]: Row,
  path: string[],
  names: string[],
  exists: (address: string) => boolean | undefined = () => true,
): SearchItem {
  const fill = (text: string, format = (name: string) => name) =>
    text.replace(/\$(\d)/g, (_, number: string) => format(names[Number(number) - 1]))
  const own = page && fill(page, encodeURIComponent)
  const to = own && exists(own) !== false ? own : treeAddress(path)
  const name = title.split(' ').findLast((word) => word.includes(`$${names.length}`))
  return { group: areaOf(to), title: fill(title), name: name ? fill(name) : '', facts: [], to }
}

/** The entry that a path belongs to, if it has a row. */
export function entryAt(path: string[]): SearchItem | undefined {
  const names: string[] = []
  let node: PathNode | undefined = root
  let entry: SearchItem | undefined
  for (const [i, key] of path.entries()) {
    const exact: PathNode | undefined = node.children.get(key)
    node = exact ?? node.children.get('*')
    if (!node) break
    if (!exact) names.push(key)
    if (node.row) entry = rowEntry(node.row, path.slice(0, i + 1), names)
  }
  return entry
}

function treeEntry(path: string[], name: string): SearchItem {
  const to = treeAddress(path)
  return { group: areaOf(to), title: path.join(' '), name, facts: [], to }
}

/** Everything in the configuration that has a name, an address or a
 * description. It never contains secrets: masked values are left out, and so
 * is everything below a node that is named like a secret. An entry whose page
 * doesn't exist opens in the Config Tree. */
export function searchEntries(config: unknown, exists?: (address: string) => boolean | undefined): SearchItem[] {
  const entries: SearchItem[] = []

  /** `owner` is the entry of a row that `path` belongs to, and `ownerDepth`
   * the length of its path. */
  function walk(value: unknown, path: string[], names: string[], node?: PathNode, owner?: SearchItem, ownerDepth = 0) {
    const key = path[path.length - 1]
    let entry = owner
    if (node?.row) {
      entry = rowEntry(node.row, path, names, exists)
      ownerDepth = path.length
      entries.push(entry)
    } else if (entry && isAddress(key)) {
      entry.facts.push({ label: path.slice(ownerDepth, -1).join(' '), value: key })
    }

    if (!isRecord(value)) {
      if (entry) addLeaf(entry, value, path, path.slice(ownerDepth).join(' '))
      return
    }

    // A node without a page is an entry of its own, with the leaves in it. The
    // nodes above the rows are only worth finding for their other leaves.
    const place = entry ? undefined : treeEntry(path, node ? '' : key)
    if (place && !node) entries.push(place)

    const settings: SearchFact[] = []
    for (const name of Object.keys(value).sort(compareNames)) {
      const child = value[name]
      const childPath = [...path, name]
      const exact = node?.children.get(name)
      const next = exact ?? node?.children.get('*')
      if (!next && isSensitiveLeaf(name)) continue
      if (place && !next && !isRecord(child)) {
        addLeaf(place, child, childPath, name)
        settings.push({ label: 'setting', value: name })
      } else {
        walk(child, childPath, exact ? names : [...names, name], next, entry, ownerDepth)
      }
    }
    place?.facts.push(...settings)
    if (place && node && place.facts.length > 0) entries.push(place)
  }

  if (isRecord(config)) walk(config, [], [], root)
  return entries
}

function addLeaf(entry: SearchItem, value: unknown, path: string[], label: string) {
  const isNaming = NAMING_LEAVES.has(path[path.length - 1])
  for (const text of asArray(value)) {
    if (!(isNaming || isAddress(text)) || text === MASK_PLACEHOLDER || isMaskedPath(path)) continue
    entry.facts.push({ label: label === 'description' ? '' : label, value: text })
  }
}
