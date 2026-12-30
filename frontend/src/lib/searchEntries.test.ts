import { describe, expect, it } from 'vitest'
import { treePath } from './configTreeLink'
import { MASK_PLACEHOLDER } from './masking'
import { search, searchIndex } from './search'
import { searchEntries } from './searchEntries'

const CONFIG = {
  firewall: {
    ipv4: {
      name: {
        'WAN-IN': {
          description: 'From outside',
          rule: { '40': { action: 'accept', description: 'Plex', destination: { address: '192.168.1.20' } } },
        },
      },
      input: { filter: { rule: { '10': { description: 'Management' } } } },
      prerouting: { raw: { rule: { '5': { description: 'Early drop' } } } },
    },
    group: { 'address-group': { SERVERS: { address: ['192.168.1.10', '192.168.1.11'] } } },
    zone: { DMZ: {} },
  },
  interfaces: {
    ethernet: {
      eth1: { address: '192.168.1.1/24', description: 'LAN', vif: { '50': { description: 'Guests' } } },
      eth2: { 'vif-s': { '7': { 'vif-c': { '8': {} } } } },
    },
    future: {
      future0: {
        description: 'Road warriors',
        mtu: '1420',
        security: { static: { peer: { phone: { mac: '02:00:00:00:00:42' } } } },
      },
    },
    pppoe: { pppoe0: { description: 'Fiber', authentication: { username: 'customer', password: 'hidden-one' } } },
    wireguard: { wg0: { peer: { tablet: { 'allowed-ips': '10.9.0.7/32' } } } },
  },
  nat: { destination: { rule: { '10': { description: 'Web server', translation: { address: '192.168.1.10' } } } } },
  nat66: {
    source: { rule: { '20': { description: 'Guests v6', translation: { address: '2001:db8:90::/64' } } } },
    destination: { rule: { '30': { description: 'Mail v6' } } },
  },
  nat64: { source: { rule: { '40': { description: 'Phones', translation: { pool: { '1': { address: '203.0.113.64' } } } } } } },
  service: {
    'dhcp-server': {
      'listen-address': '192.0.2.78',
      'client-class': { UEFI: { option: { 'bootfile-server': '192.0.2.79' } } },
      'dynamic-dns-update': {
        'forward-domain': { 'lan.example.com.': { 'dns-server': { '1': { address: '192.0.2.80' } } } },
      },
      'shared-network-name': {
        'my LAN': {
          subnet: { '192.168.1.0/24': { 'static-mapping': { nas: { mac: '02:00:00:12:34:57', 'ip-address': '192.168.1.10' } } } },
        },
      },
    },
    monitoring: { 'zabbix-agent': { server: '192.0.2.77' } },
  },
  vpn: { ipsec: { 'site-to-site': { peer: { BRANCH: { 'remote-address': 'vpn.example.org' } } } } },
  protocols: {
    static: {
      route: { '10.20.0.0/16': { 'next-hop': { '192.168.2.20': {} } } },
      table: { '100': { description: 'Second line', route: { '10.99.0.0/16': { 'next-hop': { '192.0.2.88': {} } } } } },
    },
    failover: { route: { '10.30.0.0/16': { 'next-hop': { '192.0.2.31': { check: { target: { '192.0.2.32': {} } } } } } } },
    bgp: {
      neighbor: { '203.0.113.1': { description: 'Provider' } },
      'address-family': { 'ipv4-unicast': { network: { '100.64.9.0/24': {} }, redistribute: { table: { '77': {} } } } },
    },
    rip: { interface: { eth7: {} }, neighbor: '192.0.2.61' },
    isis: { interface: { eth8: {} } },
    openfabric: { domain: { spine: { interface: { eth9: {} } } } },
    rpki: { cache: { 'rtr.example.net': { port: '323' } } },
    mpls: { ldp: { neighbor: { '10.255.7.2': { password: 'hidden-ldp' } }, 'router-id': '10.255.7.1' } },
    'segment-routing': {
      srv6: { locator: { MAIN: { prefix: '2001:db8:77::/48' } } },
      'traffic-engineering': { 'segment-list': { 'VIA-BERLIN': { index: { '10': { mpls: { label: '16077' } } } } } },
    },
    'traffic-engineering': { 'admin-group': { SLOW: { 'bit-position': '0' } } },
    ospf: { area: { '0': { network: ['192.168.2.0/24'] } }, neighbor: { '192.0.2.9': { priority: '1' } } },
  },
  vrf: {
    name: {
      red: {
        service: {
          'dhcpv6-server': {
            'shared-network-name': {
              CAMS6: { subnet: { '2001:db8:81::/64': { 'static-mapping': { dome6: { 'ipv6-address': '2001:db8:81::9' } } } } },
            },
          },
          'dhcp-server': {
            'listen-address': '192.0.2.81',
            'client-class': { DOME: { option: { 'bootfile-server': '192.0.2.82' } } },
            'dynamic-dns-update': { 'reverse-domain': { 'b.arpa.': { 'dns-server': { '1': { address: '192.0.2.83' } } } } },
            'shared-network-name': {
              CAMS: { subnet: { '192.0.2.128/25': { 'static-mapping': { dome1: { 'ip-address': '192.0.2.130' } } } } },
            },
          },
        },
        protocols: {
          static: { route: { '10.98.0.0/16': { 'next-hop': { '192.0.2.98': {} } } } },
          failover: { route: { '10.97.0.0/16': {} } },
          ospf: { area: { '1': { 'virtual-link': { '192.0.2.97': {} } } } },
          isis: { interface: { eth9: {} } },
          rpki: { cache: { '192.0.2.62': {} } },
          bgp: {
            neighbor: { '192.0.2.95': { description: 'Lab' } },
            'address-family': { 'ipv4-unicast': { network: { '10.96.0.0/16': {} } }, 'l2vpn-evpn': { vni: { '4242': {} } } },
          },
        },
      },
    },
  },
  container: { name: { web: { image: 'nginx' } } },
  pki: { certificate: { 'my cert': { certificate: 'MIIB' } } },
  policy: {
    'prefix-list': { OWN: { rule: { '10': { prefix: '198.51.100.0/24' } } } },
    route: { LAN: { rule: { '20': { description: 'TV over VPN', source: { address: '192.168.1.44' } } } } },
    route6: { LAN6: { rule: { '30': {} } } },
  },
  system: {
    'host-name': 'edge',
    'name-server': ['192.0.2.53'],
    login: { user: { anna: { 'full-name': 'Anna Example' } }, radius: { server: { '192.0.2.99': {} } } },
    'task-scheduler': { task: { nightly: {} } },
    option: { 'keyboard-layout': 'de' },
    wireless: { 'country-code': 'de' },
    conntrack: { ignore: { ipv4: { rule: { 10: { description: 'busy resolver' } } } } },
    'flow-accounting': { netflow: { server: { '192.0.2.66': {} } } },
  },
}

/** The first result for `query`, as "group: title -> address". */
function first(query: string, config: unknown = CONFIG) {
  const result = search(searchIndex(searchEntries(config)), query)[0]?.results[0]
  return result && `${result.group}: ${result.title} -> ${result.to}`
}

describe('searchEntries', () => {
  it.each([
    ['plex', 'Firewall: IPv4 WAN-IN rule 40 -> /firewall/rulesets/ipv4/custom/WAN-IN'],
    ['192.168.1.20', 'Firewall: IPv4 WAN-IN rule 40 -> /firewall/rulesets/ipv4/custom/WAN-IN'],
    ['wan-in', 'Firewall: IPv4 ruleset WAN-IN -> /firewall/rulesets/ipv4/custom/WAN-IN'],
    ['early drop', 'Firewall: IPv4 raw prerouting rule 5 -> /firewall/rulesets/ipv4/raw/prerouting'],
    ['management', 'Firewall: IPv4 input rule 10 -> /firewall/rulesets/ipv4/base/input'],
    ['servers', 'Firewall: Address group SERVERS -> /firewall/groups'],
    ['192.168.1.11', 'Firewall: Address group SERVERS -> /firewall/groups'],
    ['dmz', 'Firewall: Zone DMZ -> /firewall/zones'],
    ['eth1', 'Interfaces: Ethernet port eth1 -> /interfaces/ethernet'],
    ['192.168.1.1', 'Interfaces: Ethernet port eth1 -> /interfaces/ethernet'],
    ['eth1.50', 'Interfaces: VLAN eth1.50 -> /interfaces/ethernet'],
    ['guests', 'Interfaces: VLAN eth1.50 -> /interfaces/ethernet'],
    ['eth2.7.8', 'Interfaces: VLAN eth2.7.8 -> /interfaces/ethernet'],
    ['web server', 'NAT: Destination rule 10 -> /nat/destination'],
    ['2001:db8:90::', 'NAT: NAT66 source rule 20 -> /nat/nat66'],
    ['mail v6', 'NAT: NAT66 destination rule 30 -> /nat/nat66'],
    ['203.0.113.64', 'NAT: NAT64 rule 40 -> /nat/nat64'],
    ['nas', 'DHCP server: my LAN reservation nas -> /service/dhcp-server/networks/my%20LAN'],
    ['02:00:00:12:34:57', 'DHCP server: my LAN reservation nas -> /service/dhcp-server/networks/my%20LAN'],
    ['192.168.1.0/24', 'DHCP server: Network my LAN -> /service/dhcp-server/networks/my%20LAN'],
    ['192.0.2.99', 'System: Login RADIUS server 192.0.2.99 -> /system/more/remote-login'],
    ['nightly', 'System: Scheduled task nightly -> /system/more/tasks'],
    ['192.0.2.78', 'DHCP server: Settings -> /service/dhcp-server/networks'],
    ['uefi', 'DHCP server: Client class UEFI -> /service/dhcp-server/classes'],
    ['192.0.2.80', 'DHCP server: DNS zone lan.example.com. -> /service/dhcp-server/dns-updates'],
    ['192.0.2.81', 'DHCP server: VRF red settings -> /service/dhcp-server/networks?vrf=red'],
    ['192.0.2.128/25', 'DHCP server: VRF red network CAMS -> /service/dhcp-server/networks/CAMS?vrf=red'],
    ['dome1', 'DHCP server: VRF red CAMS reservation dome1 -> /service/dhcp-server/networks/CAMS?vrf=red'],
    ['192.0.2.82', 'DHCP server: VRF red client class DOME -> /service/dhcp-server/classes?vrf=red'],
    ['192.0.2.83', 'DHCP server: VRF red DNS zone b.arpa. -> /service/dhcp-server/dns-updates?vrf=red'],
    ['2001:db8:81::/64', 'DHCPv6 server: VRF red network CAMS6 -> /service/dhcpv6-server/networks/CAMS6?vrf=red'],
    ['dome6', 'DHCPv6 server: VRF red CAMS6 reservation dome6 -> /service/dhcpv6-server/networks/CAMS6?vrf=red'],
    ['192.0.2.77', 'Monitoring: Zabbix agent -> /service/monitoring#zabbix-agent'],
    ['tablet', 'Interfaces: WireGuard peer tablet of wg0 -> /interfaces/wireguard'],
    ['pppoe0', 'Interfaces: PPPoE pppoe0 -> /interfaces/pppoe'],
    ['fiber', 'Interfaces: PPPoE pppoe0 -> /interfaces/pppoe'],
    ['branch', 'VPN: IPsec peer BRANCH -> /vpn/ipsec-site-to-site/BRANCH'],
    ['vpn.example.org', 'VPN: IPsec peer BRANCH -> /vpn/ipsec-site-to-site/BRANCH'],
    ['10.20.0.0', 'Protocols: Static route 10.20.0.0/16 -> /protocols/static'],
    ['192.168.2.20', 'Protocols: Static route 10.20.0.0/16 -> /protocols/static'],
    ['provider', 'BGP: Neighbor 203.0.113.1 -> /protocols/bgp/neighbors'],
    ['100.64.9.0', 'BGP: Network 100.64.9.0/24 -> /protocols/bgp/networks'],
    ['table 77', 'BGP: IPv4 redistribution of table 77 -> /protocols/bgp/networks'],
    ['192.168.2.0', 'Protocols: OSPF area 0 -> /protocols/ospf'],
    ['192.0.2.9', 'Protocols: OSPF neighbor 192.0.2.9 -> /protocols/ospf'],
    ['192.0.2.97', 'Protocols: VRF red OSPF virtual link 192.0.2.97 -> /protocols/ospf?vrf=red'],
    ['web container', 'Container: Container web -> /container/containers/web'],
    ['my cert', 'PKI: Certificate my cert -> /pki/certificates'],
    ['198.51.100.0/24', 'Policy: Prefix list OWN rule 10 -> /policy/prefix-lists'],
    ['second line', 'Protocols: Routing table 100 -> /protocols/static/100'],
    ['10.99.0.0', 'Protocols: Table 100 route 10.99.0.0/16 -> /protocols/static/100'],
    ['192.0.2.88', 'Protocols: Table 100 route 10.99.0.0/16 -> /protocols/static/100'],
    ['192.0.2.32', 'Protocols: Failover route 10.30.0.0/16 -> /protocols/failover'],
    ['192.0.2.98', 'Protocols: VRF red static route 10.98.0.0/16 -> /protocols/static?vrf=red'],
    ['10.97.0.0', 'Protocols: VRF red failover route 10.97.0.0/16 -> /protocols/failover?vrf=red'],
    ['rip eth7', 'Protocols: RIP interface eth7 -> /protocols/more/rip'],
    ['192.0.2.61', 'Protocols: RIP settings -> /protocols/more/rip'],
    ['10.255.7.2', 'Protocols: LDP neighbor 10.255.7.2 -> /protocols/more/mpls'],
    ['10.255.7.1', 'Protocols: LDP settings -> /protocols/more/mpls'],
    ['2001:db8:77::', 'Protocols: SRv6 locator MAIN -> /protocols/more/segment-routing'],
    ['via-berlin', 'Protocols: Segment list VIA-BERLIN -> /protocols/more/segment-routing'],
    ['admin group slow', 'Protocols: Admin group SLOW -> /protocols/more/traffic-engineering'],
    ['rtr.example.net', 'Protocols: RPKI cache rtr.example.net -> /protocols/more/rpki'],
    ['192.0.2.62', 'Protocols: VRF red RPKI cache 192.0.2.62 -> /protocols/more/rpki?vrf=red'],
    ['192.0.2.95', 'BGP: VRF red neighbor 192.0.2.95 -> /protocols/bgp/neighbors?vrf=red'],
    ['10.96.0.0', 'BGP: VRF red network 10.96.0.0/16 -> /protocols/bgp/networks?vrf=red'],
    ['4242', 'BGP: VRF red EVPN network 4242 -> /protocols/bgp/networks?vrf=red'],
    ['is-is eth8', 'Protocols: IS-IS interface eth8 -> /protocols/more/isis'],
    ['is-is eth9', 'Protocols: VRF red IS-IS interface eth9 -> /protocols/more/isis?vrf=red'],
    ['spine', 'Protocols: OpenFabric domain spine -> /protocols/more/openfabric'],
    ['tv over', 'Policy: IPv4 policy route LAN rule 20 -> /policy/routes/ipv4/LAN'],
    ['192.168.1.44', 'Policy: IPv4 policy route LAN rule 20 -> /policy/routes/ipv4/LAN'],
    ['lan6 rule 30', 'Policy: IPv6 policy route LAN6 rule 30 -> /policy/routes/ipv6/LAN6'],
    ['anna', 'System: User anna -> /system/users'],
    ['edge', 'System: Host name -> /system/general'],
    ['192.0.2.53', 'System: DNS servers -> /system/general'],
    ['busy resolver', 'System: IPv4 tracking exception 10 -> /system/more/conntrack'],
    ['192.0.2.66', 'System: NetFlow collector 192.0.2.66 -> /system/more/traffic-export'],
  ])('finds "%s" on its page', (query, expected) => {
    expect(first(query)).toBe(expected)
  })

  it.each([
    ['future', 'Config Tree: interfaces future'],
    ['future0', 'Config Tree: interfaces future future0'],
    ['road warriors', 'Config Tree: interfaces future future0'],
    ['mtu future0', 'Config Tree: interfaces future future0'],
    ['02:00:00:00:00:42', 'Config Tree: interfaces future future0 security static peer phone'],
    ['country-code', 'Config Tree: system wireless'],
  ])('finds "%s", which has no page, in the Config Tree', (query, expected) => {
    expect(first(query)?.split(' -> ')[0]).toBe(expected)
  })

  it('opens the Config Tree at the path', () => {
    const { to } = searchEntries({ interfaces: { future: { 'a/b %': {} } } }).at(-1)!
    expect(to).toMatch(/^\/config-tree\/tree#/)
    expect(treePath(to.slice(to.indexOf('#')))).toEqual(['interfaces', 'future', 'a/b %'])
  })

  it.each([undefined, null, {}, [], 'text'])('finds nothing in %j', (config) => {
    expect(searchEntries(config)).toEqual([])
  })

  it('never has a secret, not even one that is not masked', () => {
    const secrets = (value: string) => ({
      service: {
        https: { api: { keys: { id: { app: { key: value } } } } },
        snmp: {
          community: { 'secret-community': { client: '192.0.2.200' } },
          'trap-target': { '192.0.2.9': { community: value } },
          v3: { user: { zabbix: { auth: { 'plaintext-password': value } } } },
        },
        dns: { dynamic: { name: { home: { password: value } } } },
        'dhcp-server': { 'dynamic-dns-update': { 'tsig-key': { updates: { secret: value } } } },
      },
      interfaces: { wireguard: { wg0: { 'private-key': value, peer: { a: { 'preshared-key': value } } } } },
      vpn: { ipsec: { authentication: { psk: { office: { id: '192.0.2.8', secret: value } } } } },
      protocols: { isis: { 'area-password': { md5: value }, interface: { eth1: { password: { md5: value } } } }, openfabric: { domain: { FAB: { 'domain-password': { md5: value } } } }, rip: { interface: { eth1: { authentication: { 'plaintext-password': value, md5: { '1': { password: value } } } } } }, nhrp: { tunnel: { tun0: { authentication: value } } }, bgp: { neighbor: { '192.0.2.7': { password: value } } } },
      vrf: { name: { red: { service: { 'dhcp-server': { 'dynamic-dns-update': { 'tsig-key': { updates: { secret: value } } } } } } } },
      container: { name: { db: { environment: { DB_PASSWORD: { value } } } } },
      system: { 'config-management': { 'commit-archive': { location: [value] } } },
    })
    // As the backend sends them, and as if it had failed to mask them. An
    // address is what would be found anywhere else.
    for (const value of [MASK_PLACEHOLDER, 'fd00::5ec:4e7']) {
      const config = secrets(value)
      const text = JSON.stringify(searchEntries(config))
      expect(text).toContain('Pre-shared key office')
      expect(text).not.toContain(value)
      expect(text).not.toContain('secret-community')
      expect(text).not.toContain('192.0.2.200')
      expect(first(value, config)).toBeUndefined()
      expect(first('secret-community', config)).toBeUndefined()
    }
  })
})

it('finds a DNS record by its full name and its address', () => {
  const records = { a: { nas: { address: '192.0.2.10' } }, cname: { www: { target: 'nas.example.com' } } }
  const config = { service: { dns: { forwarding: { 'authoritative-domain': { 'example.com': { records } } } } } }
  const index = searchIndex(searchEntries(config))
  for (const query of ['nas.example.com', '192.0.2.10']) {
    expect(search(index, query)[0].results[0]).toMatchObject({
      group: 'DNS forwarding',
      title: 'A record nas.example.com',
      to: '/service/dns-forwarding/records/example.com',
    })
  }
  expect(search(index, 'www')[0].results[0].title).toBe('CNAME record www.example.com')
})
