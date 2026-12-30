import { expect, it } from 'vitest'
import { interfaceUses } from './interfaceUses'

const CONFIG = {
  interfaces: {
    tunnel: { tun1: { description: 'x' }, tun10: { mirror: { ingress: 'tun1' } } },
    ethernet: { eth0: { description: 'tun1' } },
    bridge: { br0: { member: { interface: { tun1: {} } } } },
  },
  protocols: {
    static: {
      route: { '10.0.0.0/8': { interface: { tun1: {}, tun10: {} } } },
      mroute: { '10.0.0.0/8': { interface: { tun1: {} } } },
    },
    rip: { interface: { tun1: {} }, 'passive-interface': ['eth0', 'tun1'] },
    ripng: { 'distribute-list': { interface: { tun1: {} } } },
    babel: { interface: { tun1: {} } },
    pim: { interface: { tun1: {} } },
    pim6: { interface: { tun1: {} } },
    mpls: { interface: ['eth0', 'tun1'], ldp: { interface: { tun1: {} } } },
    'segment-routing': { interface: { tun1: { srv6: {} } } },
    'traffic-engineering': { interface: { tun1: { metric: '5' } } },
  },
  firewall: {
    zone: { wan: { member: { interface: ['eth0', 'tun1'] } }, lan: { member: { interface: 'tun10' } } },
    ipv4: { forward: { filter: { rule: { '10': { 'inbound-interface': { name: '!tun1' } } } } } },
  },
  vpn: { ipsec: { 'site-to-site': { peer: { dc: { vti: { bind: 'tun1' } } } } } },
  service: { 'igmp-proxy': { interface: { tun1: {} } }, 'dhcp-server': { 'listen-interface': 'tun1' } },
  vrf: {
    name: {
      red: {
        service: {
          'dhcp-server': { 'listen-interface': ['tun1', 'tun10'] },
          'dhcpv6-server': { 'shared-network-name': { LAN: { subnet: { '2001:db8::/64': { interface: 'tun1' } } } } },
        },
      },
    },
  },
}

it('finds everything that names an interface', () => {
  expect(interfaceUses(CONFIG, 'tun1')).toEqual([
    'Interfaces: Tunnel tun10',
    'Interfaces: Bridge br0',
    'Protocols: Static route 10.0.0.0/8',
    'Protocols: Static multicast route 10.0.0.0/8',
    'Protocols: RIP interface tun1',
    'Protocols: RIP settings',
    'Protocols: RIPng settings',
    'Protocols: Babel interface tun1',
    'Protocols: PIM interface tun1',
    'Protocols: PIM for IPv6 interface tun1',
    'Protocols: MPLS settings',
    'Protocols: LDP interface tun1',
    'Protocols: SRv6 interface tun1',
    'Protocols: Traffic engineering interface tun1',
    'Firewall: Zone wan',
    'Firewall: IPv4 forward rule 10',
    'VPN: IPsec peer dc',
    'service igmp-proxy interface',
    'DHCP server: Settings',
    'DHCP server: VRF red settings',
    'DHCPv6 server: VRF red network LAN',
  ])
  const arp = (entries: object) => ({ protocols: { static: { arp: { interface: { eth1: entries } } } } })
  expect(interfaceUses(arp({ address: { '192.0.2.1': {} } }), 'eth1')).toEqual(['protocols static arp interface'])
  expect(interfaceUses(arp({}), 'eth1')).toEqual([])
  expect(interfaceUses(CONFIG, 'tun2')).toEqual([])
  expect(interfaceUses(undefined, 'tun1')).toEqual([])
})
