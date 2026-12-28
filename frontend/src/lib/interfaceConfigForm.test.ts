import { describe, expect, it } from 'vitest'
import {
  bondFormat,
  bridgeFormat,
  interfaceAddressError,
  macError,
  plainFormat,
  primaryError,
  type BondValues,
} from './interfaceConfigForm'

const ETH1 = ['interfaces', 'ethernet', 'eth1']
const BOND0 = ['interfaces', 'bonding', 'bond0']
const BR0 = ['interfaces', 'bridge', 'br0']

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
    member: { interface: { eth1: { priority: '10', cost: '5', 'native-vlan': '7' }, eth2: {} } },
    stp: {},
    'enable-vlan': {},
    protocol: '802.1ad',
  })

  it('reads the options', () => {
    expect(br0).toMatchObject({
      members: [
        { name: 'eth1', priority: '10', cost: '5' },
        { name: 'eth2', priority: '', cost: '' },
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
          { name: 'eth1', priority: '10', cost: '' },
          { name: 'eth3', priority: '', cost: '' },
        ],
      }),
    ).toEqual([
      { op: 'delete', path: [...BR0, 'stp'] },
      { op: 'delete', path: [...BR0, 'member', 'interface', 'eth2'] },
      { op: 'delete', path: [...BR0, 'member', 'interface', 'eth1', 'cost'] },
      { op: 'set', path: [...BR0, 'member', 'interface', 'eth3'] },
    ])
  })

  it('creates a bridge without any options', () => {
    expect(bridgeFormat.toOps(BR0, undefined, bridgeFormat.blank)).toEqual([{ op: 'set', path: BR0 }])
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
