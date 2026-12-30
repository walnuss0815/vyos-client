import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, it } from 'vitest'
import { TcpFlagFields } from '../../components/firewall/RuleFields'
import { accessListRuleToOps, blankAccessListRule } from '../../lib/accessListForm'
import { BABEL_REDISTRIBUTE_SOURCES, babelPath, babelSettingsToOps, parseBabel } from '../../lib/babelForm'
import { BGP_FAMILIES, bgpPeerToOps, blankBgpPeer, ROUTER_PROTOCOLS } from '../../lib/bgpForm'
import {
  BGP_REDISTRIBUTE_SOURCES,
  bgpAggregateToOps,
  bgpNetworksToOps,
  bgpRedistributePath,
  blankBgpAggregate,
  blankBgpNetwork,
  kindsIn,
} from '../../lib/bgpNetworkForm'
import { fieldOps } from '../../lib/configOps'
import {
  BLANK_TIMEOUT_RULE,
  CONNTRACK_MODULES,
  conntrackSettingsToOps,
  ignoreRuleToOps,
  LOG_PROTOCOLS,
  parseConntrackSettings,
  timeoutRuleToOps,
} from '../../lib/conntrackForm'
import { dmvpnTunnelToOps, newDmvpnTunnel } from '../../lib/dmvpnForm'
import { BLANK_DNS_RECORD, DNS_RECORD_TYPES, dnsRecordToOps } from '../../lib/dnsRecordForm'
import { dummyFormat } from '../../lib/dummyForm'
import { ethernetFormat } from '../../lib/ethernetForm'
import { blankGroupValues, groupToOps } from '../../lib/firewallGroupForm'
import { rulePath, type RulesetRef } from '../../lib/firewallParse'
import { blankRuleFormValues, ruleAbilities, ruleFormToOps, type RuleAbilities } from '../../lib/firewallRuleForm'
import { rulesetSettings, rulesetToOps } from '../../lib/firewallRulesetForm'
import { BASE_CHAINS, BRIDGE_CHAINS, FIREWALL_FAMILIES, GROUP_TYPES, RAW_CHAINS } from '../../lib/firewallTypes'
import { geneveFormat } from '../../lib/geneveForm'
import { bondFormat, bridgeFormat, plainFormat, vlanFormat, type InterfaceFormat } from '../../lib/interfaceConfigForm'
import type { InterfaceOptions } from '../../lib/interfaceOptions'
import { interfacePath, vlanPath } from '../../lib/interfaceParse'
import { l2tpv3Format } from '../../lib/l2tpv3Form'
import {
  BLANK_HAPROXY_BACKEND,
  BLANK_HAPROXY_SERVICE,
  haproxyBackendToOps,
  haproxyServiceToOps,
  haproxySettingsToOps,
  newHaproxyListener,
  newHaproxyRule,
  newHaproxyServer,
  parseHaproxySettings,
} from '../../lib/loadBalancingHaproxyForm'
import {
  blankIsisAuthentication,
  blankIsisInterface,
  ISIS_LEVELS,
  ISIS_REDISTRIBUTE_SOURCES,
  isisInterfaceToOps,
  isisPath,
} from '../../lib/isisForm'
import {
  blankIsisSegment,
  DEFAULT_ROUTE_PLACES,
  isisSettingsToOps,
  parseIsis,
  PRIORITIES,
} from '../../lib/isisSettingsForm'
import { macsecFormat } from '../../lib/macsecForm'
import { blankRuleFormValues as blankNatRule, ruleFormToOps as natRuleToOps } from '../../lib/natRuleForm'
import { blankStaticFormValues, staticFormToOps } from '../../lib/natStaticForm'
import {
  blankOpenfabricDomain,
  openfabricDomainToOps,
  openfabricInterfacePath,
} from '../../lib/openfabricForm'
import { openvpnFormat } from '../../lib/openvpnForm'
import {
  blankOspfArea,
  blankOspfInterface,
  blankOspfRange,
  blankOspfVirtualLink,
  OSPF_REDISTRIBUTE_SOURCES,
  ospfAreaToOps,
  ospfInterfaceToOps,
  ospfPath,
} from '../../lib/ospfForm'
import { ospfSettingsToOps, parseOspfSettings } from '../../lib/ospfSettingsForm'
import { blankPolicyListRule, policyEntryToOps, policyListRuleToOps } from '../../lib/policyListForm'
import { blankPolicyRoute, policyRouteToOps } from '../../lib/policyRoutes'
import { pppoeFormat } from '../../lib/pppoeForm'
import { pseudoEthernetFormat } from '../../lib/pseudoEthernetForm'
import { BLANK_QOS_MATCH } from '../../lib/qosMatchForm'
import {
  BLANK_QOS_CLASS,
  BLANK_QOS_POLICY,
  nextQosPrecedence,
  QOS_POLICY_TYPES,
  qosClassToOps,
  qosPolicyToOps,
} from '../../lib/qosPolicyForm'
import { blankRedistribution, redistributionToOps } from '../../lib/redistributionForm'
import { blankRipInterface, parseRip, RIP_REDISTRIBUTE_SOURCES, ripInterfaceToOps, ripPath, ripSettingsToOps } from '../../lib/ripForm'
import { blankInterfaceFilter } from '../../lib/routeFilterForm'
import { blankRpkiCache, rpkiCacheToOps } from '../../lib/rpkiForm'
import { blankSegment, segmentListToOps } from '../../lib/segmentRoutingForm'
import { configSyncToOps, parseConfigSync, SECTION_GROUPS } from '../../lib/serviceConfigSyncForm'
import { BLANK_DHCP_SUBNET, blankDhcpRange, dhcpSubnetToOps } from '../../lib/serviceDhcpServerForm'
import { slaServerToOps } from '../../lib/serviceSlaForm'
import { blankStunnelEntry, newStunnelKey, stunnelEntryToOps } from '../../lib/serviceStunnelForm'
import { blankTarget, parseTelegraf, telegrafToOps } from '../../lib/serviceTelegrafForm'
import { sstpcFormat } from '../../lib/sstpcForm'
import { blankRoutePath, blankStaticRoute, staticRouteToOps } from '../../lib/staticRouteForm'
import { ARCHIVE_PROTOCOLS, blankLocation, locationToOps } from '../../lib/systemArchiveForm'
import { FRR_SNMP, parseSystemIp, systemIpToOps } from '../../lib/systemIpForm'
import { tunnelFormat } from '../../lib/tunnelForm'
import { virtualEthernetFormat } from '../../lib/virtualEthernetForm'
import {
  accelPppPath,
  blankClientPool,
  clientPoolToOps,
  ipv6ClientPoolToOps,
  type AccelPppKind,
} from '../../lib/vpnAccelPppForm'
import { blankRadiusServer, blankVpnUser, radiusServersToOps, USERS_NODE, vpnUsersToOps } from '../../lib/vpnAuthForm'
import { openconnectPath } from '../../lib/vpnOpenconnectForm'
import { aclToOps, macAclInterfaceToOps, macRuleFormat } from '../../lib/vppAclForm'
import { parseVppExporter, vppExporterToOps } from '../../lib/vppForm'
import {
  blankVlan,
  vppBondFormat,
  vppBridgeFormat,
  vppCrossConnectFormat,
  vppGreFormat,
  vppIpipFormat,
  vppLoopbackFormat,
  vppVxlanFormat,
} from '../../lib/vppInterfaceForm'
import { blankExclusion, cgnatPath, exclusionToOps } from '../../lib/vppNatForm'
import { BLANK_VRF, VRF_PROTOCOLS, vrfToOps } from '../../lib/vrfForm'
import { vxlanFormat } from '../../lib/vxlanForm'
import { wireguardFormat } from '../../lib/wireguardForm'
import { wirelessFormat } from '../../lib/wirelessForm'
import { wwanFormat } from '../../lib/wwanForm'
import DhcpRelayPage from '../../pages/service/DhcpRelayPage'
import UrlFilterPage from '../../pages/service/UrlFilterPage'
import { server } from '../mocks/server'
import { renderWithProviders } from '../testUtils'
import { HIDDEN } from './hook'

// Forms that serve several kinds of entries, of which the other tests only use
// some, and forms without a table. For a table, blank values are enough.

/** `values` with something in each field. */
const filled = <V extends object>(values: V): V =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      if (typeof value === 'boolean') return [key, true]
      if (Array.isArray(value)) return [key, ['1']]
      return [key, typeof value === 'object' ? filled(value) : '1']
    }),
  ) as V

it('finds the tables and changes of the forms', () => {
  const found = globalThis.__formFields.found
  fieldOps<{ name: string }>(['x'], { name: '' }, { name: '' }, { name: ['table'] })
  expect(found).toContain('["x","table"]')
  staticFormToOps('1', undefined, { ...blankStaticFormValues(), description: 'y' })
  expect(found).toContain('["nat","static","rule","1","description","y"]')
})

// --- interfaces -----------------------------------------------------------------------

it('interfaces and VLANs', () => {
  const prefixRequests = [{ id: '0', length: '', networks: [{ name: 'eth1', part: '', address: '' }] }]
  function add<V extends InterfaceOptions>(path: string[], { toOps, blank }: InterfaceFormat<V>, own?: Partial<V>) {
    toOps(path, undefined, { ...blank, prefixRequests, ...own })
  }
  const of = (type: string) => interfacePath(type, 'x')

  add(of('bonding'), bondFormat)
  add(of('bridge'), bridgeFormat)
  add(of('dummy'), dummyFormat)
  add(of('ethernet'), ethernetFormat)
  add(of('geneve'), geneveFormat)
  add(of('input'), plainFormat)
  add(of('l2tpv3'), l2tpv3Format)
  add(of('loopback'), plainFormat)
  add(of('macsec'), macsecFormat)
  add(of('openvpn'), openvpnFormat)
  add(of('pppoe'), pppoeFormat)
  add(of('pseudo-ethernet'), pseudoEthernetFormat)
  add(of('sstpc'), sstpcFormat)
  add(of('tunnel'), tunnelFormat)
  add(of('virtual-ethernet'), virtualEthernetFormat)
  add(of('vti'), plainFormat)
  add(of('vxlan'), vxlanFormat)
  add(of('wireguard'), wireguardFormat)
  add(of('wireless'), wirelessFormat('passphrase'))
  add(of('wwan'), wwanFormat)

  // The pages with InterfaceCards.
  for (const type of ['bonding', 'bridge', 'ethernet', 'pseudo-ethernet', 'virtual-ethernet', 'wireless']) {
    for (const vlan of [{ type: 'vif', id: '1' }, { type: 'vif-s', id: '1' }, { type: 'vif-c', id: '1.2' }] as const) {
      add(vlanPath(type, { parent: 'x', ...vlan }), vlanFormat, { type: vlan.type })
    }
  }

  add(of('vpp bonding'), vppBondFormat, { vlans: [blankVlan()] })
  add(of('vpp bridge'), vppBridgeFormat, { members: [{ name: 'x', bvi: false }] })
  add(of('vpp gre'), vppGreFormat)
  add(of('vpp ipip'), vppIpipFormat)
  add(of('vpp loopback'), vppLoopbackFormat, { vlans: [blankVlan()] })
  add(of('vpp vxlan'), vppVxlanFormat)
  add(of('vpp xconnect'), vppCrossConnectFormat)
})

it('route maps of VRFs and of the router', () => {
  const protocolsOf = (family: keyof typeof VRF_PROTOCOLS) => ({
    ...BLANK_VRF[family],
    protocols: VRF_PROTOCOLS[family].map((protocol) => ({ protocol, routeMap: '' })),
  })
  const families = { ipv4: protocolsOf('ipv4'), ipv6: protocolsOf('ipv6') }
  vrfToOps(undefined, { ...BLANK_VRF, name: 'x', ...families })
  const system = parseSystemIp(undefined)
  systemIpToOps(system, { ...system, ...families, frrSnmp: Object.keys(FRR_SNMP) })
})

// --- firewall ------------------------------------------------------------------------

type RuleOption = Parameters<RuleAbilities['has']>[0]

/** Which option decides whether the form shows another one, see ruleAbilities. */
const SHOWN_WITH: Partial<Record<RuleOption, RuleOption>> = {
  inboundInterfaceGroup: 'inboundInterface',
  outboundInterfaceGroup: 'outboundInterface',
  recentTime: 'recentCount',
  packetLengthExclude: 'packetLength',
  noLaterFragments: 'laterFragments',
  noIpsecIn: 'ipsecIn',
  noIpsecOut: 'ipsecOut',
  routeType: 'routeLookup',
  greKey: 'greVersion',
  greInnerProtocol: 'greVersion',
  greHasKey: 'greVersion',
  greHasNoKey: 'greVersion',
  greHasChecksum: 'greVersion',
  greHasNoChecksum: 'greVersion',
  greHasSequence: 'greVersion',
  greHasNoSequence: 'greVersion',
  setHopLimit: 'setTtl',
  addSourceFor: 'addSourceTo',
  addDestinationTo: 'addSourceTo',
  addDestinationFor: 'addSourceTo',
  logGroup: 'logLevel',
  logSnapshotLength: 'logLevel',
  logQueueThreshold: 'logLevel',
  macGroup: 'macAddress',
  macAddressMask: 'macAddress',
  asNumbers: 'countries',
  geoipInverse: 'countries',
}

const RULESETS: RulesetRef[] = [
  ...FIREWALL_FAMILIES.flatMap((family): RulesetRef[] => [
    ...BASE_CHAINS.map((id): RulesetRef => ({ family, kind: 'base', id })),
    ...RAW_CHAINS.map((id): RulesetRef => ({ family, kind: 'raw', id })),
    { family, kind: 'custom', id: 'X' },
    { family, kind: 'policy', id: 'X' },
  ]),
  ...BRIDGE_CHAINS.map((id): RulesetRef => ({ family: 'bridge', kind: 'base', id })),
  { family: 'bridge', kind: 'custom', id: 'X' },
]

/** The names of the TCP flags are only in the fields. */
async function allTcpFlags() {
  const flags = { tcpFlags: [] as string[], tcpFlagsUnset: [] as string[] }
  renderWithProviders(
    <TcpFlagFields
      values={{ tcpFlags: [], tcpFlagsUnset: [] }}
      onChange={({ tcpFlags = [], tcpFlagsUnset = [] }) => {
        flags.tcpFlags.push(...tcpFlags)
        flags.tcpFlagsUnset.push(...tcpFlagsUnset)
      }}
    />,
  )
  for (const flag of screen.getAllByRole('checkbox')) await userEvent.click(flag)
  return flags
}

it('firewall rules and policy routes', async () => {
  const flags = await allTcpFlags()
  for (const ref of RULESETS) {
    const { actions, has } = ruleAbilities(ref)
    const isShown = (option: RuleOption): boolean => {
      const other = SHOWN_WITH[option]
      return has(option) && (!other || isShown(other))
    }
    const shown = <V extends object>(blank: V): V => ({
      ...blank,
      ...Object.fromEntries(Object.entries(filled(blank)).filter(([option]) => isShown(option as RuleOption))),
    })
    const { source, destination, ...options } = blankRuleFormValues()
    const values = { ...shown(options), ...flags, source: shown(source), destination: shown(destination) }
    // The form only has it for the source there.
    if (ref.kind === 'policy') values.destination.macAddress = ''
    for (const action of actions) ruleFormToOps(rulePath(ref, '1'), ref.family, undefined, { ...values, action })
  }
})

it('rulesets', () => {
  for (const ref of RULESETS) {
    if (ref.kind === 'policy') policyRouteToOps(ref, undefined, blankPolicyRoute())
    else rulesetToOps(ref, undefined, rulesetSettings(undefined))
  }
})

it('firewall groups', () => {
  for (const type of GROUP_TYPES) groupToOps(type, 'X', undefined, blankGroupValues())
})

it('connection tracking', () => {
  const settings = parseConntrackSettings(undefined)
  const events = Object.keys(LOG_PROTOCOLS)
  conntrackSettingsToOps(settings, {
    ...settings,
    modules: Object.keys(CONNTRACK_MODULES),
    logNew: events,
    logUpdate: events,
    logDestroy: events,
  })
})

it('exceptions from connection tracking', async () => {
  const flags = await allTcpFlags()
  for (const family of FIREWALL_FAMILIES) {
    const blank = blankRuleFormValues()
    const { address, port, addressGroup, networkGroup, domainGroup, portGroup, macGroup } = filled(blank.source)
    const match = {
      ...blank.source,
      ...{ address, port, addressGroup, networkGroup, domainGroup, portGroup },
      ...(family === 'ipv6' && { macGroup }),
    }
    const values = { ...blank, ...flags, description: '1', protocol: '1', interfaceName: '1' }
    ignoreRuleToOps(family, '1', undefined, { ...values, source: match, destination: match })
    timeoutRuleToOps(undefined, { ...BLANK_TIMEOUT_RULE, family, number: '1' })
  }
})

// --- NAT and load balancing -------------------------------------------------------

it('NAT rules', () => {
  for (const kind of ['source', 'destination', 'source66', 'destination66'] as const) {
    natRuleToOps(kind, '1', undefined, { ...filled(blankNatRule()), backends: [{ address: '1', weight: '1' }] })
  }
  staticFormToOps('1', undefined, filled(blankStaticFormValues()))
})

it('HAProxy', () => {
  const lists = {
    name: 'x',
    logs: [{ facility: 'all', level: '' }],
    headers: [{ name: 'X', value: '' }],
    rules: [newHaproxyRule('1')],
  }
  haproxyServiceToOps(undefined, { ...BLANK_HAPROXY_SERVICE, ...lists, listeners: [newHaproxyListener()] })
  haproxyBackendToOps(undefined, { ...BLANK_HAPROXY_BACKEND, ...lists, servers: [newHaproxyServer()] })
  const settings = parseHaproxySettings(undefined)
  haproxySettingsToOps(settings, { ...settings, logs: lists.logs })
})

// --- routing ----------------------------------------------------------------------------

it('policy lists', () => {
  const lists = [
    ...(['prefix-list', 'prefix-list6', 'as-path-list'] as const),
    ...(['community-list', 'extcommunity-list', 'large-community-list'] as const),
  ]
  const accessLists = ['access-list', 'access-list6'] as const
  for (const node of [...lists, ...accessLists, 'route-map' as const]) policyEntryToOps(node, 'X', undefined, '')
  for (const node of lists) {
    policyListRuleToOps(node, { list: 'X', number: '1' }, undefined, blankPolicyListRule())
  }
  for (const node of accessLists) {
    accessListRuleToOps(node, { list: '1', number: '1' }, undefined, blankAccessListRule())
  }
})

/** The routing protocols exist once for the router and once for each VRF. */
const PROTOCOL_ROOTS = [ROUTER_PROTOCOLS, ['vrf', 'name', 'x', 'protocols']]

it('static routes', () => {
  const route = { ...blankStaticRoute(), nextHops: [blankRoutePath()], interfaces: [blankRoutePath()] }
  for (const family of ['ipv4', 'ipv6'] as const) {
    for (const table of [undefined, '100']) staticRouteToOps(ROUTER_PROTOCOLS, family, 'x', undefined, route, table)
    for (const root of PROTOCOL_ROOTS) staticRouteToOps(root, family, 'x', undefined, route)
  }
})

it.each(PROTOCOL_ROOTS.map((root) => [root]))('redistribution at %j', (root) => {
  const add = (path: string[], source: string, more: object = {}) =>
    redistributionToOps(path, undefined, { ...blankRedistribution(), ...more, source })
  for (const family of BGP_FAMILIES) {
    for (const source of [...BGP_REDISTRIBUTE_SOURCES[family.key], 'table 1']) add(bgpRedistributePath(root, family), source)
  }
  for (const version of ['ospf', 'ospfv3'] as const) {
    for (const source of OSPF_REDISTRIBUTE_SOURCES[version]) add(ospfPath(root, version, 'redistribute'), source)
  }
  add(ospfPath(root, 'ospf', 'redistribute'), 'table 1')
  const levels = ISIS_LEVELS.map((level) => ({ level, metric: '', routeMap: '' }))
  for (const [family, sources] of Object.entries(ISIS_REDISTRIBUTE_SOURCES)) {
    for (const source of sources) add(isisPath(root, 'redistribute', family), source, { levels })
  }
})

it('BGP neighbors and peer groups', () => {
  const own = { localAs: '1', localAsMode: 'no-prepend replace-as', localRole: 'peer', localRoleStrict: true }
  for (const root of PROTOCOL_ROOTS) {
    bgpPeerToOps(root, 'neighbor', '192.0.2.1', undefined, { ...blankBgpPeer(), ...own })
    bgpPeerToOps(root, 'neighbor', 'eth0', undefined, blankBgpPeer())
    bgpPeerToOps(root, 'peer-group', 'X', undefined, { ...blankBgpPeer(), ...own })
  }
})

it('BGP networks of all address families', () => {
  for (const root of PROTOCOL_ROOTS) {
    // A VRF has no labeled ones, but the same table.
    for (const kind of [...kindsIn(root), 'labeled-unicast'] as const) {
      bgpNetworksToOps(root, undefined, kind, ['192.0.2.0/24', '2001:db8::/32'], blankBgpNetwork())
    }
    for (const kind of ['unicast', 'multicast'] as const) {
      for (const prefix of ['192.0.2.0/24', '2001:db8::/32']) {
        bgpAggregateToOps(root, undefined, { ...blankBgpAggregate(), prefix, kind })
      }
    }
  }
})

it.each(PROTOCOL_ROOTS.map((root) => [root]))('OSPF at %j', (root) => {
  for (const version of ['ospf', 'ospfv3'] as const) {
    for (const type of ['normal', 'stub', 'nssa']) {
      ospfAreaToOps(root, version, '1', undefined, { ...blankOspfArea(), type, ranges: [blankOspfRange()] })
    }
    ospfInterfaceToOps(root, version, 'eth0', undefined, { ...blankOspfInterface(), passive: true })
  }
  ospfInterfaceToOps(root, 'ospf', 'eth0', undefined, { ...blankOspfInterface(), neverPassive: true })
  for (const authentication of ['plaintext-password', 'md5', 'null']) {
    const login = { authentication, password: 'x', keys: [{ id: '1', key: 'x' }] }
    ospfInterfaceToOps(root, 'ospf', 'eth0', undefined, { ...blankOspfInterface(), ...login })
    const virtualLinks = [{ ...blankOspfVirtualLink(), ...login, router: '192.0.2.1' }]
    ospfAreaToOps(root, 'ospf', '1', undefined, { ...blankOspfArea(), virtualLinks })
  }
  const v3 = parseOspfSettings(undefined, 'ospfv3')
  ospfSettingsToOps(root, 'ospfv3', v3, v3)
  const settings = { ...parseOspfSettings(undefined, 'ospf'), segmentRouting: true }
  ospfSettingsToOps(root, 'ospf', settings, {
    ...settings,
    summaries: [{ prefix: 'x', tag: '', hidden: false }],
    filters: [{ list: '1', sources: [] }],
    neighbors: [{ address: '192.0.2.1', priority: '', pollInterval: '' }],
    segments: [{ prefix: 'x', index: '', explicitNull: false, keepLabel: false }],
  })
})

it.each(PROTOCOL_ROOTS.map((root) => [root]))('IS-IS at %j', (root) => {
  const settings = parseIsis(undefined)
  for (const authentication of ['md5', 'plaintext-password']) {
    const login = { ...blankIsisAuthentication(), authentication, password: 'x' }
    isisSettingsToOps(root, settings, { ...settings, areaPassword: login, domainPassword: login })
    isisInterfaceToOps(isisPath(root, 'interface', 'eth0'), undefined, { ...blankIsisInterface(), ...login })
  }
  const levels = { level1: true, level2: true }
  isisSettingsToOps(root, settings, {
    ...settings,
    defaultRoutes: DEFAULT_ROUTE_PLACES.map((place) => ({ place, always: true, metric: '', routeMap: '' })),
    segments: (['index', 'absolute'] as const).map((kind) => ({ ...blankIsisSegment(), prefix: kind, kind })),
    noLoadSharing: 'level-1 level-2',
    tiebreakers: ['downstream', 'lowest-backup-metric', 'node-protecting'].map((type) => ({ type, index: '1', ...levels })),
    remoteList: 'x',
    remoteLevel: 'level-1 level-2',
  })
  for (const priority of PRIORITIES) {
    isisSettingsToOps(root, settings, { ...settings, priorityLimit: { 'level-1': priority, 'level-2': priority } })
  }
})

it('OpenFabric', () => {
  for (const authentication of ['md5', 'plaintext-password']) {
    const login = { ...blankIsisAuthentication(), authentication, password: 'x' }
    openfabricDomainToOps(undefined, { ...blankOpenfabricDomain(), name: 'x', password: login })
    isisInterfaceToOps(openfabricInterfacePath('x', 'eth0'), undefined, { ...blankIsisInterface(), ...login })
  }
})

it('RIP and Babel', () => {
  const filters = { ...blankInterfaceFilter(), interfaces: [{ ...blankInterfaceFilter(), interface: 'eth0', accessIn: '1' }] }
  for (const version of ['rip', 'ripng'] as const) {
    const settings = parseRip(undefined, version)
    ripSettingsToOps(version, settings, { ...settings, filters })
    for (const splitHorizon of ['poison-reverse', 'disable']) {
      ripInterfaceToOps(version, undefined, { ...blankRipInterface(), name: 'eth0', splitHorizon })
    }
    for (const source of RIP_REDISTRIBUTE_SOURCES[version]) {
      redistributionToOps(ripPath(version, 'redistribute'), undefined, { ...blankRedistribution(), source })
    }
  }
  const babel = parseBabel(undefined)
  babelSettingsToOps(babel, { ...babel, filters4: filters, filters6: filters })
  for (const [family, sources] of Object.entries(BABEL_REDISTRIBUTE_SOURCES)) {
    for (const source of sources) {
      redistributionToOps(babelPath('redistribute', family), undefined, { ...blankRedistribution(), source })
    }
  }
})

it('RPKI servers and segment lists', () => {
  for (const root of PROTOCOL_ROOTS) rpkiCacheToOps(root, undefined, { ...blankRpkiCache(), name: 'x' })
  for (const [family, prefix] of [
    ['ipv4', '192.0.2.0/24'],
    ['ipv6', '2001:db8::/32'],
  ]) {
    const segments = ['spf', 'strict-spf'].map((algorithm) => ({ ...blankSegment('1'), kind: 'prefix', prefix, algorithm }))
    segments.push({ ...blankSegment('1'), kind: 'adjacency', source: prefix, destination: prefix })
    segmentListToOps(undefined, { name: family, segments })
  }
})

// --- QoS and VPN --------------------------------------------------------------------------

const CAKE_CHOICES = 'blind, src-host, dst-host, host, flow, dual-src-host, dual-dst-host, triple-isolate'

it('QoS policies', () => {
  for (const [type, { classes }] of Object.entries(QOS_POLICY_TYPES)) {
    const policy = { ...BLANK_QOS_POLICY, type, name: 'x', precedences: [nextQosPrecedence([])] }
    qosPolicyToOps(undefined, policy)
    // Until 2026.03, CAKE has an option for each choice.
    if (type === 'cake') qosPolicyToOps(undefined, { ...policy, flowIsolation: CAKE_CHOICES, natLookup: true }, true)
    if (classes) qosClassToOps(policy, undefined, { ...BLANK_QOS_CLASS, number: '1', matches: [BLANK_QOS_MATCH] })
  }
})

it('users, RADIUS servers and pools of VPN servers', () => {
  const radius = (path: string[]) => radiusServersToOps([...path, 'server'], [], [blankRadiusServer()])
  for (const kind of ['l2tp', 'pptp', 'sstp', 'pppoe', 'ipoe'] satisfies AccelPppKind[]) {
    if (kind !== 'ipoe') vpnUsersToOps(accelPppPath(kind, 'authentication', ...USERS_NODE), [], [blankVpnUser()])
    radius(accelPppPath(kind, 'authentication', 'radius'))
    clientPoolToOps(kind, undefined, blankClientPool())
    ipv6ClientPoolToOps(kind, undefined, {
      name: 'x',
      prefixes: [{ prefix: 'x', mask: '' }],
      delegates: [{ prefix: 'x', length: '' }],
    })
  }
  vpnUsersToOps(openconnectPath('authentication', ...USERS_NODE), [], [blankVpnUser()])
  radius(openconnectPath('authentication', 'radius'))
  radius(openconnectPath('accounting', 'radius'))
})

it('DMVPN', () => {
  dmvpnTunnelToOps(undefined, { ...newDmvpnTunnel(), name: 'x', mappings: [{ address: 'x', publicAddress: '' }] })
})

// --- VPP, services and system ----------------------------------------------------------------

it('ACLs and exclusions from NAT of VPP', () => {
  aclToOps('mac', undefined, { name: 'x', description: '' })
  macRuleFormat.toOps({ acl: 'x', number: '1' }, undefined, macRuleFormat.blank)
  macAclInterfaceToOps(undefined, { name: 'x', acl: '' })
  exclusionToOps(cgnatPath('exclude', 'rule'))(undefined, blankExclusion('1'))
})

it('ranges of the DHCP server', () => {
  for (const base of [['service'], ['vrf', 'name', 'x', 'service']]) {
    dhcpSubnetToOps(base, 'x', 'x', undefined, { ...BLANK_DHCP_SUBNET, ranges: [blankDhcpRange([])] })
  }
})

it('DNS records', () => {
  for (const type of DNS_RECORD_TYPES) {
    dnsRecordToOps({ domain: 'x', type, name: 'x' }, undefined, { ...BLANK_DNS_RECORD, value: 'x', values: ['x'] })
  }
})

it('monitoring', () => {
  const telegraf = parseTelegraf(undefined)
  telegrafToOps(telegraf, {
    ...telegraf,
    'prometheus-client': blankTarget('prometheus-client'),
    influxdb: blankTarget('influxdb'),
    loki: blankTarget('loki'),
    splunk: blankTarget('splunk'),
    'azure-data-explorer': blankTarget('azure-data-explorer'),
  })
  const exporter = parseVppExporter(undefined)
  vppExporterToOps(exporter, exporter)
  for (const name of ['owamp-server', 'twamp-server'] as const) slaServerToOps(name)({ port: '' }, { port: '' })
})

it('stunnel', () => {
  for (const mode of ['server', 'client'] as const) {
    stunnelEntryToOps(mode, undefined, { ...blankStunnelEntry(), name: 'x', keys: [newStunnelKey()] })
  }
})

it('config sync', () => {
  const values = parseConfigSync(undefined)
  configSyncToOps(values, { ...values, sections: SECTION_GROUPS.flatMap(({ sections }) => sections) })
})

it('places for copies of the configuration', () => {
  for (const protocol of ARCHIVE_PROTOCOLS) locationToOps(undefined, { ...blankLocation(), name: 'x', protocol })
})

it.each([
  { page: 'DHCP relays', Page: DhcpRelayPage, service: { 'dhcp-relay': {}, 'dhcpv6-relay': {} } },
  { page: 'URL filter', Page: UrlFilterPage, service: { webproxy: { 'url-filtering': { squidguard: {} } } } },
])('pauses the $page', async ({ Page, service }) => {
  server.use(
    http.get('/api/config/tree', ({ request }) =>
      HttpResponse.json({ data: new URL(request.url).searchParams.get('path') === 'service' ? service : {} }),
    ),
    http.get('/api/service/webproxy/lists', () => HttpResponse.json({ categories: [] })),
  )
  renderWithProviders(<Page />)
  for (const pause of await screen.findAllByRole('button', { name: /^Pause / })) await userEvent.click(pause)
})

// Has to be the last one: it needs the tables of the calls above.
it('has no hidden options that are in no table anymore', () => {
  expect(HIDDEN.filter((entry) => !globalThis.__formFields.hiddenFound.has(entry))).toEqual([])
})
