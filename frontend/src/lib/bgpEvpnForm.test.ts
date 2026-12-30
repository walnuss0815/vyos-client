import { describe, expect, it } from 'vitest'
import { bgpEvpnPath, bgpEvpnToOps, blankBgpEvpn, blankEvpnVni, missingForEvpn, parseBgpEvpn, stopsAnnouncing } from './bgpEvpnForm'
import { ROUTER_PROTOCOLS } from './bgpForm'
import { applyOp, get } from './queuedRows'

const VRF = ['vrf', 'name', 'red', 'protocols']
const TARGETS = { both: ['64512:1'], import: ['64512:2', '64512:3'], export: ['64512:4'] }
const COMMON = { rd: '64512:1', 'route-target': TARGETS, 'advertise-svi-ip': {}, 'advertise-default-gw': {} }
const EVPN = {
  ...COMMON,
  'advertise-all-vni': {},
  'rt-auto-derive': {},
  'mac-vrf': { soo: '64512:9' },
  flooding: { disable: {}, 'head-end-replication': {} },
  advertise: { ipv4: { unicast: { 'route-map': 'A' } }, ipv6: { unicast: {} } },
  'default-originate': { ipv4: {}, ipv6: {} },
  'advertise-pip': '192.0.2.1',
  'disable-ead-evi-rx': {},
  'disable-ead-evi-tx': {},
  'ead-es-frag': { 'evi-limit': '10' },
  'ead-es-route-target': { export: ['64512:5', '64512:6'] },
  vni: { '100': COMMON, '200': {} },
}
const parse = (evpn: unknown) => parseBgpEvpn({ bgp: { 'address-family': { 'l2vpn-evpn': evpn } } })

describe.each([[ROUTER_PROTOCOLS], [VRF]])('EVPN at %j', (root) => {
  it('reads, queues and removes every option', () => {
    const evpn = parse(EVPN)
    expect(bgpEvpnToOps(root, evpn, evpn)).toEqual([])
    const tree = bgpEvpnToOps(root, blankBgpEvpn(), evpn).reduce(applyOp, undefined)
    expect(get(tree, bgpEvpnPath(root))).toEqual(EVPN)

    const withoutNetworks = { ...evpn, vnis: [] }
    const removed = bgpEvpnToOps(root, evpn, blankBgpEvpn()).reduce(applyOp, tree)
    expect(get(removed, bgpEvpnPath(root))).toEqual({ vni: {} })
    expect(bgpEvpnToOps(root, withoutNetworks, blankBgpEvpn())).toEqual([{ op: 'delete', path: bgpEvpnPath(root) }])
  })

  it('stays as it is with empty nodes', () => {
    const evpn = parse({ flooding: {}, advertise: { ipv4: {} }, 'route-target': {}, vni: { '100': { 'route-target': {} } } })
    expect(bgpEvpnToOps(root, evpn, evpn)).toEqual([])
  })
})

describe('what EVPN needs', () => {
  const vxlan = (options: object = {}) => ({ vni: '100', 'source-address': '192.0.2.1', parameters: { nolearning: {} }, ...options })
  const bridge = (member: string, options: object = {}) => ({ member: { interface: { [member]: {} } }, ...options })
  const missing = (changed: object, interfaces: object, more: object = {}) =>
    missingForEvpn(
      { ...blankBgpEvpn(), ...changed },
      { root: ROUTER_PROTOCOLS, interfaces, vrfVni: '', routerAdvertises: false, ...more },
    ).map(({ text }) => text)

  it('is a VXLAN interface with a local address in a bridge', () => {
    const all = { advertiseAll: true }
    expect(missing({}, {})).toEqual([])
    expect(missing(all, {})).toEqual(['There is no VXLAN interface yet.'])
    expect(missing(all, { vxlan: { vxlan1: vxlan() }, bridge: { br1: bridge('vxlan1') } })).toEqual([])
    expect(missing(all, { vxlan: { vxlan1: { vni: '100', remote: '192.0.2.2' } } })).toEqual([
      'vxlan1 needs a local address. Other routers send to it.',
      'vxlan1 has to be in a bridge.',
      'vxlan1 should not learn addresses by itself, because EVPN tells them.',
    ])
  })

  it('is an interface with the number of each network', () => {
    const external = { vxlan: { vxlan0: vxlan({ vni: undefined, 'vlan-to-vni': { '10-20': { vni: '10010-10020' } } }) } }
    const vnis = ['100', '10015'].map((vni) => ({ ...blankEvpnVni(), vni }))
    expect(missing({ vnis }, external)).toEqual(['No VXLAN interface has the number 100.'])
  })

  it('is a VXLAN of its own for a VRF', () => {
    const inVrf = { root: VRF, vrfVni: '4000', routerAdvertises: true }
    const routes = { advertiseIpv4: true }
    const overlay = { vxlan: { vxlan4: vxlan({ vni: '4000' }) }, bridge: { br4: bridge('vxlan4', { vrf: 'red' }) } }
    expect(missing(routes, overlay, inVrf)).toEqual([])
    expect(missing(routes, overlay, { ...inVrf, vrfVni: '', routerAdvertises: false })).toEqual([
      'The router itself has to announce its VXLAN networks.',
      'VRF red needs a number (VNI) for its routes.',
    ])
    expect(missing(routes, {}, inVrf)).toEqual(['No VXLAN interface has the number 4000 of the VRF.'])
    expect(missing(routes, { ...overlay, bridge: { br4: bridge('vxlan4') } }, inVrf)).toEqual([
      'The bridge br4 of vxlan4 has to be in VRF red.',
    ])
  })

  it('is no list of networks in a VRF if the router announces them all', () => {
    const vnis = [{ ...blankEvpnVni(), vni: '100' }]
    expect(missing({ vnis }, {}, { root: VRF, routerAdvertises: true })).toEqual([expect.stringMatching(/remove the numbers here/)])
  })
})

it('knows when other routers lose networks', () => {
  const blank = blankBgpEvpn()
  expect(stopsAnnouncing({ ...blank, advertiseAll: true }, blank)).toBe(true)
  expect(stopsAnnouncing({ ...blank, defaultIpv6: true }, { ...blank, advertiseAll: true })).toBe(true)
  expect(stopsAnnouncing(blank, { ...blank, advertiseAll: true })).toBe(false)
  expect(stopsAnnouncing({ ...blank, rd: '64512:1' }, blank)).toBe(false)
})
