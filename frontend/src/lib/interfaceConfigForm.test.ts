import { describe, expect, it } from 'vitest'
import {
  arpStops,
  bondFormat,
  bridgeFormat,
  bridgeVlanProblem,
  evpnSegmentError,
  forwardingDelayError,
  interfaceAddressError,
  macError,
  newBridgeMember,
  plainFormat,
  portType,
  primaryError,
  qosMapError,
  systemMacError,
  taggedVlanError,
  vlanFormat,
  vlanIdError,
  withVlanAware,
  type BondValues,
  type BridgeValues,
} from './interfaceConfigForm'

const ETH1 = ['interfaces', 'ethernet', 'eth1']
const BOND0 = ['interfaces', 'bonding', 'bond0']
const BR0 = ['interfaces', 'bridge', 'br0']

describe('VLANs in VLANs', () => {
  const inner = { ...vlanFormat.blank, type: 'vif-c' as const, outer: '4000' }

  it('leaves out what the chosen kind does not have', () => {
    const values = { ...inner, ingressQos: '0:1', protocol: '802.1q' }
    const path = [...ETH1, 'vif-s', '4000', 'vif-c', '5']
    expect(vlanFormat.toOps(path, undefined, values)).toEqual([{ op: 'set', path }])
  })

  it('checks the whole number', () => {
    const vlans = [{ parent: 'eth1', id: '4000.5', type: 'vif-c' as const }]
    expect(vlanIdError('5', inner, 'eth1', vlans)).toBe('VLAN 4000.5 already exists. Enter another one.')
    expect(vlanIdError('5', vlanFormat.blank, 'eth1', vlans)).toBeUndefined()
    expect(vlanIdError('4000', inner, 'bond10', [])).toMatch(/bond10\.4000\.4000 is longer/)
  })
})

describe('plainFormat', () => {
  const eth1 = plainFormat.parse({
    address: ['192.0.2.1/24', 'dhcpv6'],
    description: 'LAN',
    disable: {},
    vrf: 'red',
    mtu: '1400',
    mac: '00:53:00:00:00:01',
    offload: { gro: {} },
  })

  it('reads the options', () => {
    expect(eth1).toEqual({
      ...plainFormat.blank,
      description: 'LAN',
      disabled: true,
      addresses: ['192.0.2.1/24', 'dhcpv6'],
      vrf: 'red',
      mtu: '1400',
      mac: '00:53:00:00:00:01',
    })
    expect(plainFormat.parse(undefined)).toEqual(plainFormat.blank)
    expect(plainFormat.parse({ address: 'dhcp' }).addresses).toEqual(['dhcp'])
  })

  it('queues only what changed', () => {
    expect(plainFormat.toOps(ETH1, eth1, { ...eth1 })).toEqual([])
    expect(
      plainFormat.toOps(ETH1, eth1, { ...eth1, addresses: ['dhcpv6', 'dhcp'], disabled: false, vrf: '', mtu: '1500' }),
    ).toEqual([
      { op: 'delete', path: [...ETH1, 'disable'] },
      { op: 'set', path: [...ETH1, 'address'], value: 'dhcp', additive: true },
      { op: 'delete', path: [...ETH1, 'address'], value: '192.0.2.1/24' },
      { op: 'delete', path: [...ETH1, 'vrf'] },
      { op: 'set', path: [...ETH1, 'mtu'], value: '1500' },
    ])
  })

  it('creates a VLAN without any options', () => {
    const path = [...ETH1, 'vif', '20']
    expect(plainFormat.toOps(path, undefined, plainFormat.blank)).toEqual([{ op: 'set', path }])
  })
})

describe('bondFormat', () => {
  it('reads the options and leaves out the default mode', () => {
    expect(bondFormat.parse({ member: { interface: 'eth1' } })).toMatchObject({ members: ['eth1'], mode: '' })
    expect(
      bondFormat.parse({
        member: { interface: ['eth1', 'eth2'] },
        mode: 'active-backup',
        primary: 'eth2',
        'hash-policy': 'encap3+4',
        'lacp-rate': 'fast',
        'min-links': '1',
      }),
    ).toMatchObject({
      members: ['eth1', 'eth2'],
      mode: 'active-backup',
      primary: 'eth2',
      hashPolicy: 'encap3+4',
      lacpRate: 'fast',
      minLinks: '1',
    })
  })

  it('creates a bond with everything in one go', () => {
    expect(
      bondFormat.toOps(BOND0, undefined, {
        ...bondFormat.blank,
        members: ['eth1', 'eth2'],
        addresses: ['192.0.2.1/24'],
        lacpRate: 'fast',
      }),
    ).toEqual([
      { op: 'set', path: [...BOND0, 'address'], value: '192.0.2.1/24', additive: true },
      { op: 'set', path: [...BOND0, 'member', 'interface'], value: 'eth1', additive: true },
      { op: 'set', path: [...BOND0, 'member', 'interface'], value: 'eth2', additive: true },
      { op: 'set', path: [...BOND0, 'lacp-rate'], value: 'fast' },
    ])
  })
})

describe('primaryError', () => {
  const bond = (values: Partial<BondValues>) => ({ ...bondFormat.blank, members: ['eth1'], ...values })

  it('needs a member and a mode that has one', () => {
    expect(primaryError(bond({}))).toBeUndefined()
    expect(primaryError(bond({ mode: 'active-backup', primary: 'eth1' }))).toBeUndefined()
    expect(primaryError(bond({ mode: 'active-backup', primary: 'eth2' }))).toMatch(/not a member/)
    expect(primaryError(bond({ primary: 'eth1' }))).toMatch(/only possible with active-backup/i)
  })
})

describe('bridgeFormat', () => {
  const br0 = bridgeFormat.parse({
    member: { interface: { eth1: { priority: '10', cost: '5', 'native-vlan': '7', 'allowed-vlan': ['8', '10-20'], isolated: {} }, eth2: {} } },
    stp: {},
    'enable-vlan': {},
    protocol: '802.1ad',
  })

  it('reads the options', () => {
    expect(br0).toMatchObject({
      members: [
        { name: 'eth1', priority: '10', cost: '5', untagged: '7', tagged: ['8', '10-20'], isolated: true },
        { name: 'eth2', priority: '', cost: '', untagged: '', tagged: [] },
      ],
      stp: true,
      vlanAware: true,
      vlanProtocol: '802.1ad',
    })
    expect(bridgeFormat.parse({})).toEqual(bridgeFormat.blank)
  })

  it('changes members without touching their other options', () => {
    expect(bridgeFormat.toOps(BR0, br0, { ...br0 })).toEqual([])
    expect(
      bridgeFormat.toOps(BR0, br0, {
        ...br0,
        stp: false,
        members: [
          { ...br0.members[0], cost: '' },
          { ...newBridgeMember(false), name: 'eth3' },
        ],
      }),
    ).toEqual([
      { op: 'delete', path: [...BR0, 'stp'] },
      { op: 'delete', path: [...BR0, 'member', 'interface', 'eth2'] },
      { op: 'delete', path: [...BR0, 'member', 'interface', 'eth1', 'cost'] },
      { op: 'set', path: [...BR0, 'member', 'interface', 'eth3'] },
    ])
  })

  it('changes the VLANs of members', () => {
    const eth1 = [...BR0, 'member', 'interface', 'eth1']
    const members = [{ ...br0.members[0], untagged: '', tagged: ['8', '30'], bpduGuard: true }, br0.members[1]]
    expect(bridgeFormat.toOps(BR0, br0, { ...br0, members })).toEqual([
      { op: 'delete', path: [...eth1, 'native-vlan'] },
      { op: 'set', path: [...eth1, 'allowed-vlan'], value: '30', additive: true },
      { op: 'delete', path: [...eth1, 'allowed-vlan'], value: '10-20' },
      { op: 'set', path: [...eth1, 'bpdu-guard'] },
    ])
  })

  it('removes the VLANs of the members with VLAN-aware, because VyOS rejects them then', () => {
    const eth1 = [...BR0, 'member', 'interface', 'eth1']
    expect(bridgeFormat.toOps(BR0, br0, { ...br0, ...withVlanAware(br0, false) })).toEqual([
      { op: 'delete', path: [...BR0, 'enable-vlan'] },
      { op: 'delete', path: [...eth1, 'native-vlan'] },
      { op: 'delete', path: [...eth1, 'allowed-vlan'], value: '8' },
      { op: 'delete', path: [...eth1, 'allowed-vlan'], value: '10-20' },
    ])
  })

  it('puts members without a VLAN into VLAN 1 when the bridge becomes VLAN-aware', () => {
    const { members } = withVlanAware({ ...br0, vlanAware: false }, true)
    expect(members?.map(({ untagged }) => untagged)).toEqual(['7', '1'])
    expect(newBridgeMember(true).untagged).toBe('1')
    expect(newBridgeMember(false).untagged).toBe('')
  })

  it('creates a bridge without any options', () => {
    expect(bridgeFormat.toOps(BR0, undefined, bridgeFormat.blank)).toEqual([{ op: 'set', path: BR0 }])
  })
})

describe('VLANs of bridge ports', () => {
  const port = (untagged: string, ...tagged: string[]) => ({ ...newBridgeMember(false), untagged, tagged })

  it('calls the ports what a switch calls them', () => {
    expect(portType(port(''))).toBeUndefined()
    expect(portType(port('10'))).toBe('Access port')
    expect(portType(port('10', '10'))).toBe('Access port')
    expect(portType(port('', '10'))).toBe('Trunk')
    expect(portType(port('1', '10-20'))).toBe('Trunk')
  })

  it('finds addresses that no port leads to', () => {
    const bridge = (changed: Partial<BridgeValues>) => ({
      ...bridgeFormat.blank,
      vlanAware: true,
      addresses: ['192.0.2.1/24'],
      members: [port('10', '30-39')],
      ...changed,
    })
    expect(bridgeVlanProblem(bridge({}), ['10', '35'])).toMatch(/^The addresses of the bridge itself are in VLAN 1\./)
    expect(bridgeVlanProblem(bridge({ addresses: [] }), ['10', '35'])).toBeUndefined()
    expect(bridgeVlanProblem(bridge({ members: [port('1')] }), [])).toBeUndefined()
    expect(bridgeVlanProblem(bridge({ members: [port('', '1-5')] }), ['40'])).toMatch(/no member carries VLAN 40, so its/i)
    expect(bridgeVlanProblem(bridge({ addresses: [] }), ['40', '50'])).toMatch(/VLAN 40 and 50, so their/)
    // Members can be added later, and without VLANs everything passes.
    expect(bridgeVlanProblem(bridge({ members: [] }), ['40'])).toBeUndefined()
    expect(bridgeVlanProblem(bridge({ vlanAware: false }), [])).toBeUndefined()
  })

  it.each(['1', '4094', '10-20'])('accepts the VLAN %s', (value) => expect(taggedVlanError(value)).toBeUndefined())
  it.each(['0', '4095', '20-10', '10-10', '10-', '1-2-3', 'x'])('rejects the VLAN %s', (value) => {
    expect(taggedVlanError(value)).toMatch(/enter a number from 1 to 4094/i)
  })

  it('allows only the delays that work with STP', () => {
    const bridge = (stp: boolean, forwardingDelay: string) => ({ ...bridgeFormat.blank, stp, forwardingDelay })
    expect(forwardingDelayError(bridge(false, '200'))).toBeUndefined()
    expect(forwardingDelayError(bridge(true, '31'))).toMatch(/from 2 to 30/)
  })
})

describe('vlanFormat', () => {
  it('reads and changes the priorities', () => {
    const path = [...ETH1, 'vif', '20']
    const vlan = vlanFormat.parse({ 'ingress-qos': '0:1 1:6', address: 'dhcp' })
    expect(vlan).toMatchObject({ ingressQos: '0:1 1:6', egressQos: '', addresses: ['dhcp'] })
    expect(vlanFormat.toOps(path, vlan, { ...vlan, ingressQos: '', egressQos: '1:2' })).toEqual([
      { op: 'delete', path: [...path, 'ingress-qos'] },
      { op: 'set', path: [...path, 'egress-qos'], value: '1:2' },
    ])
  })

  it('checks the pairs', () => {
    for (const value of ['', '0:1', ' 0:1  7:7 ']) expect(qosMapError(value)).toBeUndefined()
    for (const value of ['1', '1:', ':', '1:2:3', '1:9', '0:1,1:2']) expect(qosMapError(value)).toMatch(/pairs like/)
  })
})

describe('rare options of a bond', () => {
  const bond = (values: Partial<BondValues>) => ({ ...bondFormat.blank, ...values })

  it('reads and removes them', () => {
    const before = bondFormat.parse({
      'arp-monitor': { interval: '500', target: '192.0.2.1' },
      'mii-mon-interval': '0',
      evpn: { uplink: {}, 'es-id': '5' },
    })
    expect(before).toMatchObject({ arpInterval: '500', arpTargets: ['192.0.2.1'], linkInterval: '0', evpnUplink: true })
    expect(
      bondFormat.toOps(BOND0, before, { ...before, arpInterval: '', arpTargets: [], evpnUplink: false }),
    ).toEqual([
      { op: 'delete', path: [...BOND0, 'arp-monitor', 'interval'] },
      { op: 'delete', path: [...BOND0, 'arp-monitor', 'target'], value: '192.0.2.1' },
      { op: 'delete', path: [...BOND0, 'evpn', 'uplink'] },
    ])
  })

  it('knows when the check with ARP stops', () => {
    expect(arpStops(bond({ arpInterval: '500' }))).toBe(true)
    expect(arpStops(bond({ arpInterval: '500', linkInterval: '0' }))).toBe(false)
    expect(arpStops(bond({ arpInterval: '0' }))).toBe(false)
  })

  it('checks the MAC address of the system and the segment', () => {
    expect(systemMacError(bond({ systemMac: '02:00:00:00:00:01' }))).toBeUndefined()
    expect(systemMacError(bond({ systemMac: '01:00:00:00:00:01' }))).toMatch(/multicast/)
    expect(systemMacError(bond({ systemMac: '02:00:00:00:00:01', mode: 'active-backup' }))).toMatch(/only possible/i)
    for (const id of ['', '5', '00:11:22:33:44:55:AA:BB:CC:DD']) expect(evpnSegmentError(id)).toBeUndefined()
    for (const id of ['0', '70000', '00:11']) expect(evpnSegmentError(id)).toMatch(/10 bytes/)
  })
})

describe('checks', () => {
  it.each(['dhcp', 'dhcpv6', '192.0.2.1/24', '2001:db8::1/64', '192.0.2.0/31'])('accepts the address %s', (value) => {
    expect(interfaceAddressError(value)).toBeUndefined()
  })
  it.each(['192.0.2.1', 'dhcp4', '192.0.2.0/24', '192.0.2.1/33'])('rejects the address %s', (value) => {
    expect(interfaceAddressError(value)).toBeTruthy()
  })

  it('checks MAC addresses', () => {
    expect(macError('')).toBeUndefined()
    expect(macError('00:53:00:aB:cd:EF')).toBeUndefined()
    expect(macError('00-53-00-ab-cd-ef')).toMatch(/enter a mac address/i)
  })
})
