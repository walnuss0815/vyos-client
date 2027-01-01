import { menuItems } from '../components/menu'
import { AREA_TABS, MORE_PAGES, SERVICE_PAGES, VPP_INTERFACE_PAGES } from '../pages/areaTabs'
import type { SearchItem } from './search'

/** Other words that people look for, where the page has a different name. */
export const OTHER_WORDS: Record<string, string> = {
  '/interfaces/live': 'link speed traffic',
  '/interfaces/neighbors':
    'arp ndp devices mac static fixed entries wake-on-lan wol neighbour proxy arp',
  '/interfaces/ethernet':
    'vlan qinq 802.1ad port wan dhcp client prefix delegation speed duplex flow control offload gro tso ring buffer network card nic ethtool mirror redirect proxy arp source validation 802.1x eapol certificate',
  '/interfaces/bonding': 'qinq lag lacp link aggregation arp monitor evpn multihoming 802.1x eapol',
  '/interfaces/bridge': 'switch vlan trunk access port tagged untagged native isolated stp spanning tree bpdu guard igmp snooping',
  '/interfaces/wireguard': 'vpn tunnel peer wg qr code',
  '/interfaces/openvpn': 'vpn tunnel server client site-to-site vtun ovpn provider totp mfa push route',
  '/interfaces/pppoe': 'internet access dsl fiber provider dial-up wan',
  '/interfaces/more/tunnels': 'gre gretap ipip sit 6in4 ip6gre erspan ipv6 tunnel broker hurricane electric',
  '/interfaces/more/vti': 'virtual tunnel interface ipsec route-based vpn',
  '/interfaces/more/loopback': 'lo router id',
  '/interfaces/more/vxlan': 'evpn vni overlay data center hypervisor tunnel vtep',
  '/interfaces/more/geneve': 'gnv vni overlay hypervisor tunnel nsx ovn',
  '/interfaces/more/l2tpv3': 'l2tpeth pseudowire ethernet tunnel layer 2',
  '/interfaces/more/macsec': '802.1ae encryption mka cak ckn cable',
  '/interfaces/more/pseudo-ethernet': 'peth macvlan second mac address',
  '/interfaces/more/virtual-ethernet': 'veth pair cable vrf netns network namespace',
  '/interfaces/more/input': 'ifb redirect shaping incoming download qos',
  '/interfaces/more/wireless':
    'wifi wlan wireless access point ssid hotspot wpa wpa2 wpa3 wep radius channel band 802.11 country station client guest hostapd',
  '/interfaces/more/wwan': 'wwan lte 5g 4g umts cellular modem sim apn internet access backup',
  '/interfaces/more/sstpc': 'vpn windows sstp client dial-up',
  '/protocols/live': 'routing table',
  '/protocols/static': 'default route gateway routing tables',
  '/protocols/ospf': 'area virtual link summary graceful restart stub nssa segment routing',
  '/protocols/ospfv3': 'area ipv6 graceful restart stub nssa',
  '/protocols/failover': 'second internet line backup wan gateway check ping dual multi-wan default route',
  '/protocols/bgp/neighbors':
    'evpn l2vpn vpnv4 vpnv6 labeled unicast flowspec address family peers sessions autonomous system asn provider ebgp ibgp route map prefix list filter md5 password bfd communities local as next hop',
  '/protocols/bgp/peer-groups': 'templates neighbors',
  '/protocols/bgp/networks':
    'announce advertise redistribute aggregate address summary route leaking between vrf import vpn mpls l3vpn srv6 sid route distinguisher target evpn vxlan vni',
  '/protocols/bgp/settings':
    'router id system as timers best path multipath ecmp med local preference distance dampening confederation graceful restart route reflector listen range dynamic neighbors bmp monitoring',
  '/protocols/more/bfd': 'bidirectional detection fast failover neighbor lost bgp ospf is-is static route timers',
  '/protocols/more/rip': 'routing information protocol rfc 2453 neighbors distribute list md5 password old router',
  '/protocols/more/ripng': 'rip ipv6 routing information protocol neighbors distribute list',
  '/protocols/more/isis':
    'is-is intermediate system net level 1 level 2 area provider clns segment routing srv6 fast reroute lfa redistribute',
  '/protocols/more/openfabric': 'is-is leaf spine fabric data center data centre domain net tier',
  '/protocols/more/babel': 'mesh wireless wi-fi routing neighbors rtt diversity distribute list',
  '/protocols/more/rpki': 'bgp route origin validation roa cache validator rtr hijack routinator invalid',
  '/protocols/more/mpls': 'ldp label switching distribution protocol lsp transport address neighbors md5 password provider ttl',
  '/protocols/more/segment-routing': 'srv6 locator sid usid hmac ipv6 encapsulation',
  '/protocols/more/traffic-engineering': 'mpls te link bandwidth reservable metric admin group affinity ospf isis',
  '/protocols/more/igmp-proxy': 'iptv tv television multicast igmpproxy provider streaming entertain upstream downstream',
  '/protocols/more/pim':
    'multicast routing pim-sm sparse mode rendezvous point rp igmp ssm source-specific mroute static multicast route rpf bsr',
  '/protocols/more/pim6': 'multicast routing pimv6 sparse mode rendezvous point rp mld ssm source-specific bsr',
  '/firewall/rulesets': 'rules connection state rate limit log countries geoip raw prerouting notrack untracked bridge firewall layer 2 mac vlan ethernet',
  '/firewall/groups': 'aliases block list url remote dynamic nested port knocking',
  '/firewall/global-options': 'state policy redirects reverse path rp_filter timeouts conntrack resolver',
  '/firewall/flowtables': 'offload fast path hardware acceleration fasttrack',
  '/nat/source': 'masquerade snat',
  '/nat/destination': 'port forwarding dnat load balancing redirect hairpin',
  '/nat/static': 'one-to-one 1:1',
  '/nat/nat66': 'ipv6 nptv6 npt prefix translation masquerade',
  '/nat/nat64': 'ipv6 only dns64 jool ipv4 translation',
  '/nat/cgnat': 'carrier-grade nat provider customers shared address port block deterministic 100.64.0.0/10',
  '/nat/translations': 'conntrack sessions connections',
  '/vpn/ipsec-crypto': 'psk pre-shared key proposal encryption phase 1 phase 2',
  '/vpn/ipsec-remote-access': 'ikev2 road warrior phones clients',
  '/vpn/ipsec-settings': 'log level interfaces',
  '/vpn/dmvpn': 'nhrp hub spoke mgre multipoint gre ipsec profile next hop',
  '/vpn/openconnect': 'anyconnect ocserv',
  '/policy/lists': 'acl access lists wildcard inverse mask as path communities extcommunity',
  '/policy/route-maps': 'bgp ospf filter routes next hop community med prepend rpki evpn continue',
  '/policy/local-route': 'policy based routing pbr',
  '/policy/routes': 'policy based routing pbr vpn second line provider devices split tunnel table',
  '/qos/policies': 'traffic shaping bandwidth limit',
  '/qos/interfaces': 'shaping incoming traffic',
  '/high-availability/vrrp': 'failover cluster',
  '/high-availability/virtual-servers': 'load balancer keepalived ipvs lvs',
  '/load-balancing/wan': 'multi-wan failover',
  '/load-balancing/haproxy': 'reverse proxy',
  '/pki/cas': 'generate create download export crt pem revocation list crl',
  '/pki/key-material': 'generate create',
  '/pki/certificates': 'generate create download export pem self-signed ssl tls acme lets encrypt',
  '/service/dhcp-server/networks':
    'reservations static mappings network boot pxe tftp unifi wpad static routes high availability failover names in dns vrf',
  '/service/dhcp-server/classes': 'option 82 circuit id',
  '/service/dhcp-server/dns-updates': 'ddns dynamic dns tsig key rfc 2136',
  '/service/dhcp-server/leases': 'devices',
  '/service/dhcp-relay': 'dhcpv6 relay',
  '/service/dns-forwarding/settings': 'dns resolver name servers cache dns64',
  '/service/dns-forwarding/records': 'local dns names a aaaa cname mx txt srv ptr wildcard authoritative zone',
  '/service/https': 'api keys',
  '/service/monitoring':
    'prometheus zabbix exporter network events telegraf influxdb loki splunk azure data explorer blackbox probe grafana sla owamp twamp latency packet loss',
  '/service/suricata': 'ids ips intrusion detection snort attacks alerts emerging threats',
  '/service/config-sync': 'synchronization second router secondary cluster vrrp backup copy configuration',
  '/service/webproxy/settings': 'squid http cache transparent intercept ldap login cache peer parent',
  '/service/webproxy/url-filter':
    'squidguard block websites domains categories blacklist parental control children adult content safe search',
  '/service/stunnel': 'tls ssl encryption wrapper tunnel psk starttls socks',
  '/service/pppoe-server': 'provider isp bras bng access concentrator customers subscribers dormitory radius accel-ppp',
  '/service/ipoe-server':
    'provider isp bras bng ip over ethernet customers subscribers dormitory mac address radius accel-ppp',
  '/system/general': 'host name dns servers time zone',
  '/system/hardware': 'temperature sensors fans disks',
  '/system/users': 'passwords ssh keys accounts one-time codes otp totp mfa two-factor 2fa',
  '/system/syslog': 'logging marker console',
  '/system/history': 'commits revisions undo restore changes',
  '/system/backup': 'download export restore',
  '/system/power': 'reboot restart shutdown rollback',
  '/system/images': 'update upgrade vyos version',
  '/system/more/tasks': 'cron crontab scheduler scripts jobs',
  '/system/more/commit-archive': 'backup copy upload scp sftp git revisions config management',
  '/system/more/login': 'banner motd session timeout auto logout',
  '/system/more/remote-login': 'aaa authentication central users',
  '/system/more/options':
    'sysctl kernel parameters proxy keyboard layout performance tuned serial console lcd hugepages logrotate mitigations',
  '/system/more/conntrack':
    'conntrack sessions table size full limit helper alg ftp sip pptp timeouts flow accounting notrack log connections',
  '/system/more/traffic-export': 'ipfix flow accounting collector who uses the bandwidth ntopng',
  '/system/more/ip':
    'frr ecmp multipath hashing load sharing arp neighbor table size dad forwarding mss probing path mtu route map import table snmp bmp irdp',
  '/system/vpp/overview': 'dpdk userspace fast path hugepages network card nic kernel bypass acceleration',
  '/system/vpp/nat44': 'masquerade port forwarding twice-nat hairpin',
  '/system/vpp/cgnat': 'carrier-grade nat provider deterministic',
  '/system/vpp/acls': 'access control list filter permit deny macip',
  '/system/vpp/traffic-export': 'ipfix sflow flowprobe collector',
  '/system/vpp/interfaces/xconnect': 'l2 patch',
  '/diagnostics/connections': 'conntrack sessions',
}

/** Words for an option that not every version of VyOS has. */
const WORDS_OF_OPTIONS: [to: string, words: string, option: string][] = [
  ['/interfaces/ethernet', 'interrupt coalescing', 'interfaces ethernet * interrupt-coalescing'],
  ['/interfaces/more/pseudo-ethernet', 'anycast gateway', 'interfaces pseudo-ethernet * anycast-gateway'],
  ['/protocols/bgp/neighbors', 'link-state', 'protocols bgp neighbor * address-family link-state'],
  ['/protocols/more/segment-routing', 'segment list sr-te', 'protocols segment-routing traffic-engineering'],
  ['/firewall/rulesets', 'asn', 'firewall ipv4 name * rule * source geoip asn'],
  ['/firewall/global-options', 'geoip country database maxmind', 'firewall global-options geoip'],
  ['/vpn/ipsec-crypto', 'ppk post-quantum', 'vpn ipsec authentication ppk'],
  ['/vpn/ipsec-settings', 'dos flood protection cookies', 'vpn ipsec options dos-protection'],
  ['/vpn/ipsec-settings', 'threads', 'vpn ipsec options threads'],
  ['/service/dhcp-server/classes', 'pxe uefi bios vendor class', 'service dhcp-server client-class * vendor-class-id'],
  ['/system/syslog', 'tls', 'system syslog remote * tls'],
  ['/system/more/login', 'operators', 'system login operator-group'],
  ['/system/more/options', 'watchdog', 'system watchdog'],
  ['/system/more/options', 'kdump', 'system option kdump'],
  ['/system/more/options', 'fips', 'system option fips'],
]

const page = (area: string | undefined, name: string, to: string): SearchItem => ({
  group: 'Pages',
  title: area ? `${area} › ${name}` : name,
  name,
  facts: [
    ...[area, OTHER_WORDS[to]].filter((value) => value !== undefined).map((value) => ({ value })),
    ...WORDS_OF_OPTIONS.filter(([address]) => address === to).map(([, value, option]) => ({
      value,
      option: option.split(' '),
    })),
  ],
  to,
})

/** Areas with tabs of their own below one of the menu. */
const SUB_AREAS = [
  { to: '/protocols/bgp', label: 'BGP', tabs: AREA_TABS.bgp },
  {
    to: '/system/vpp',
    label: 'VPP dataplane',
    tabs: [...AREA_TABS.vpp, ...VPP_INTERFACE_PAGES.map(({ to, title }) => ({ to, label: title }))],
  },
]

const tabs = [
  ...Object.values(AREA_TABS).flat(),
  ...Object.values(MORE_PAGES)
    .flat()
    .map(({ to, title }) => ({ to, label: title })),
].filter((tab) => !SUB_AREAS.some((area) => tab.to.startsWith(area.to)))

/** Every page of the menu and its tabs. */
export const searchPages: SearchItem[] = menuItems.flatMap(({ to, label }) => {
  const own = tabs.filter((tab) => tab.to.startsWith(`${to}/`))
  // An area without tabs has a page at its own address.
  if (own.length > 0) {
    return [
      ...own.map((tab) => page(label, tab.label, tab.to)),
      ...SUB_AREAS.filter((area) => area.to.startsWith(`${to}/`)).flatMap((area) =>
        area.tabs.map((tab) => page(area.label, tab.label, tab.to)),
      ),
    ]
  }
  if (to !== '/service') return [page(undefined, label, to)]
  return [
    page(undefined, label, to),
    ...SERVICE_PAGES.flatMap((service) =>
      service.tabs
        ? service.tabs.map((tab) => page(service.title, tab.label, tab.to))
        : [page(label, service.title, service.to)],
    ),
  ]
})

const areas = [...SUB_AREAS, ...SERVICE_PAGES.map(({ to, title }) => ({ to, label: title })), ...menuItems]

/** The name of the area that an address belongs to. */
export const areaOf = (address: string) =>
  areas.find(({ to }) => address === to || (address.startsWith(to) && '/#'.includes(address[to.length])))?.label ?? ''
