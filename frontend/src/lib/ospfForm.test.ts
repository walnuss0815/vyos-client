import { describe, expect, it } from 'vitest'
import {
  blankOspfArea,
  blankOspfInterface,
  blankOspfRange,
  blankOspfVirtualLink,
  hasNeighborsByAreaMethod,
  isSameOspfArea,
  ospfAreaIdError,
  ospfAreaToOps,
  ospfInterfaceToOps,
  ospfInterfaceWarning,
  parseOspfAreas,
  parseOspfInterfaces,
} from './ospfForm'

const BASE = ['protocols']

describe('areas', () => {
  const PATH = ['protocols', 'ospf', 'area', '1']
  const parse = (area: unknown, version: 'ospf' | 'ospfv3' = 'ospf') =>
    parseOspfAreas({ [version]: { area: { '1': area } } }, version)[0]

  it('adds an area with everything in one go', () => {
    const after = {
      ...blankOspfArea(),
      networks: ['192.0.2.0/24'],
      type: 'nssa',
      translate: 'always',
      ranges: [{ ...blankOspfRange(), prefix: '192.0.0.0/16' }],
    }
    expect(ospfAreaToOps(BASE, 'ospf', '1', undefined, after)).toEqual([
      { op: 'set', path: [...PATH, 'network'], value: '192.0.2.0/24', additive: true },
      { op: 'set', path: [...PATH, 'area-type', 'nssa'] },
      { op: 'set', path: [...PATH, 'area-type', 'nssa', 'translate'], value: 'always' },
      { op: 'set', path: [...PATH, 'range', '192.0.0.0/16'] },
    ])
    expect(ospfAreaToOps(BASE, 'ospf', '1', undefined, blankOspfArea())).toEqual([{ op: 'set', path: PATH }])
  })

  it('replaces the type, without options that the new one does not have', () => {
    const before = parse({ 'area-type': { nssa: { translate: 'always', 'no-summary': {} } } })
    expect(before).toMatchObject({ type: 'nssa', translate: 'always', noSummary: true })
    expect(ospfAreaToOps(BASE, 'ospf', '1', before, { ...before, type: 'stub' })).toEqual([
      { op: 'delete', path: [...PATH, 'area-type'] },
      { op: 'set', path: [...PATH, 'area-type', 'stub'] },
      { op: 'set', path: [...PATH, 'area-type', 'stub', 'no-summary'] },
    ])
    expect(ospfAreaToOps(BASE, 'ospf', '1', before, { ...before, type: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'area-type'] },
    ])
  })

  it('changes an option of the type', () => {
    const before = parse({ 'area-type': { stub: { 'default-cost': '5' } } })
    expect(ospfAreaToOps(BASE, 'ospf', '1', before, { ...before, defaultCost: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'area-type', 'stub', 'default-cost'] },
    ])
  })

  it('uses only options that OSPFv3 has', () => {
    const after = { ...blankOspfArea(), type: 'nssa', defaultCost: '5', translate: 'always', originateDefault: true }
    const path = ['protocols', 'ospfv3', 'area', '1', 'area-type', 'nssa']
    expect(ospfAreaToOps(BASE, 'ospfv3', '1', undefined, after)).toEqual([
      { op: 'set', path },
      { op: 'set', path: [...path, 'default-information-originate'] },
    ])
  })

  it('leaves an area with every option as it is', () => {
    const area = {
      network: '192.0.2.0/24',
      authentication: 'md5',
      'area-type': { normal: {} },
      range: { '10.0.0.0/8': { cost: '5', substitute: '10.0.0.0/7', advertise: {} } },
      'import-list': '10',
      'export-list': '20',
      shortcut: 'default',
      'virtual-link': {
        '192.0.2.2': { 'hello-interval': '5', authentication: { md5: { 'key-id': { '1': { 'md5-key': '•' } } } } },
        '192.0.2.3': { authentication: { 'plaintext-password': '•' } },
        '192.0.2.4': {},
      },
    }
    const before = parse(area)
    expect(before).toMatchObject({ importList: '10', exportList: '20', shortcut: 'default' })
    expect(ospfAreaToOps(BASE, 'ospf', '1', before, before)).toEqual([])
  })

  it('adds, changes and removes virtual links in a VRF', () => {
    const base = ['vrf', 'name', 'red', 'protocols']
    const links = [...base, 'ospf', 'area', '1', 'virtual-link']
    const before = parse({
      'virtual-link': {
        '192.0.2.2': { 'dead-interval': '20', authentication: { md5: { 'key-id': { '1': { 'md5-key': '•' } } } } },
        '192.0.2.3': {},
      },
    })
    const [first] = before.virtualLinks
    const changed = { ...first, deadInterval: '', keys: [...first.keys, { id: '2', key: 'new' }] }
    const added = { ...blankOspfVirtualLink(), router: '192.0.2.4 ' }
    expect(ospfAreaToOps(base, 'ospf', '1', before, { ...before, virtualLinks: [changed, added] })).toEqual([
      { op: 'delete', path: [...links, '192.0.2.3'] },
      { op: 'delete', path: [...links, '192.0.2.2', 'dead-interval'] },
      { op: 'set', path: [...links, '192.0.2.2', 'authentication', 'md5', 'key-id', '2', 'md5-key'], value: 'new' },
      { op: 'set', path: [...links, '192.0.2.4'] },
    ])
    const plain = { ...first, authentication: 'plaintext-password', password: 'secret' }
    expect(ospfAreaToOps(base, 'ospf', '1', before, { ...before, virtualLinks: [plain, before.virtualLinks[1]] })).toEqual([
      { op: 'delete', path: [...links, '192.0.2.2', 'authentication', 'md5'] },
      { op: 'set', path: [...links, '192.0.2.2', 'authentication', 'plaintext-password'], value: 'secret' },
    ])
  })

  it('keeps the keys of a virtual link that also has a password', () => {
    const links = [...PATH, 'virtual-link']
    const both = { 'plaintext-password': '•', md5: { 'key-id': { '1': { 'md5-key': '•' } } } }
    const before = parse({ 'virtual-link': { '192.0.2.2': { authentication: both } } })
    const [link] = before.virtualLinks
    const switchTo = (changed: object) =>
      ospfAreaToOps(BASE, 'ospf', '1', before, { ...before, virtualLinks: [{ ...link, ...changed }] })
    const auth = [...links, '192.0.2.2', 'authentication']
    expect(link).toMatchObject({ authentication: 'plaintext-password', keys: [{ id: '1' }] })
    expect(switchTo({})).toEqual([])
    expect(switchTo({ authentication: 'md5' })).toEqual([{ op: 'delete', path: [...auth, 'plaintext-password'] }])
    expect(switchTo({ authentication: 'null' })).toEqual([
      { op: 'delete', path: [...auth, 'plaintext-password'] },
      { op: 'delete', path: [...auth, 'md5'] },
      { op: 'set', path: [...auth, 'null'] },
    ])
    expect(switchTo({ authentication: '' })).toEqual([{ op: 'delete', path: auth }])
  })

  it('knows both forms of an ID', () => {
    expect(isSameOspfArea('0', '0.0.0.0')).toBe(true)
    expect(isSameOspfArea('256', '0.0.1.0')).toBe(true)
    expect(isSameOspfArea('1', '0.0.0.2')).toBe(false)
    expect(isSameOspfArea('', '0')).toBe(false)
  })

  it('checks the ID', () => {
    for (const id of ['0', '4294967295', '0.0.0.1']) expect(ospfAreaIdError(id)).toBeUndefined()
    for (const id of ['-1', '4294967296', 'x', '2001:db8::1']) expect(ospfAreaIdError(id)).toMatch(/^Enter a number/)
  })
})

describe('interfaces', () => {
  const PATH = ['protocols', 'ospf', 'interface', 'eth1']
  const AUTH = [...PATH, 'authentication']
  const parse = (iface: unknown) => parseOspfInterfaces({ ospf: { interface: { eth1: iface } } }, 'ospf')[0]
  const TWO_KEYS = { authentication: { md5: { 'key-id': { '10': { 'md5-key': '••' }, '2': { 'md5-key': '••' } } } } }

  it('reads all MD5 keys', () => {
    expect(parse(TWO_KEYS)).toMatchObject({
      authentication: 'md5',
      keys: [
        { id: '2', key: undefined },
        { id: '10', key: undefined },
      ],
    })
  })

  it('adds and removes a key without touching the others', () => {
    const before = parse(TWO_KEYS)
    expect(
      ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, {
        ...before,
        keys: [
          { id: '2', key: undefined },
          { id: '3', key: 'new' },
        ],
      }),
    ).toEqual([
      { op: 'delete', path: [...AUTH, 'md5', 'key-id', '10'] },
      { op: 'set', path: [...AUTH, 'md5', 'key-id', '3', 'md5-key'], value: 'new' },
    ])
  })

  it('removes the old method before it sets another', () => {
    const before = parse(TWO_KEYS)
    const after = { ...before, authentication: 'plaintext-password', password: 'secret' }
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, after)).toEqual([
      { op: 'delete', path: [...AUTH, 'md5'] },
      { op: 'set', path: [...AUTH, 'plaintext-password'], value: 'secret' },
    ])
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, { ...before, authentication: 'null' })).toEqual([
      { op: 'delete', path: [...AUTH, 'md5'] },
      { op: 'set', path: [...AUTH, 'null'] },
    ])
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, { ...before, authentication: '' })).toEqual([
      { op: 'delete', path: AUTH },
    ])
  })

  it('keeps a password that is left blank', () => {
    const before = parse({ authentication: { 'plaintext-password': '••' }, cost: '5' })
    expect(before.methods).toEqual(['plaintext-password'])
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, { ...before, cost: '6' })).toEqual([
      { op: 'set', path: [...PATH, 'cost'], value: '6' },
    ])
  })

  it('does not show an exception from the default as passive', () => {
    const before = parse({ passive: { disable: {} } })
    expect(before.passive).toBe(false)
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, before)).toEqual([])
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, { ...before, passive: true, neverPassive: false })).toEqual([
      { op: 'delete', path: [...PATH, 'passive', 'disable'] },
    ])
  })

  it('adds an interface without any options', () => {
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', undefined, blankOspfInterface())).toEqual([{ op: 'set', path: PATH }])
  })

  it('leaves an interface with every option as it is', () => {
    const before = parse({
      area: '0',
      bandwidth: '100',
      bfd: { profile: 'fast' },
      'hello-multiplier': '4',
      'ldp-sync': { holddown: '5', disable: {} },
      'retransmit-interval': '6',
      'retransmit-window': '60',
      'transmit-delay': '2',
      ifmtu: '1400',
      'instance-id': '3',
      passive: { disable: {} },
      authentication: { null: {} },
    })
    expect(before).toMatchObject({ bfd: true, bfdProfile: 'fast', helloMultiplier: '4', ldpSyncOff: true, mtu: '1400' })
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, before)).toEqual([])
  })

  it('removes the BFD profile together with BFD', () => {
    const before = parse({ bfd: { profile: 'fast' } })
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, { ...before, bfd: false })).toEqual([
      { op: 'delete', path: [...PATH, 'bfd'] },
    ])
  })

  it('makes an interface an exception from the default', () => {
    const before = parse({ passive: {} })
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, { ...before, passive: false, neverPassive: true })).toEqual([
      { op: 'set', path: [...PATH, 'passive', 'disable'] },
    ])
    expect(ospfInterfaceToOps(BASE, 'ospf', 'eth1', before, { ...before, passive: false })).toEqual([
      { op: 'delete', path: [...PATH, 'passive'] },
    ])
  })
})

it('knows whether neighbors depend on the authentication of an area', () => {
  const hasNeighbors = (area: object, iface: object = {}, passiveByDefault = false, name = 'eth1') => {
    const protocols = { ospf: { area, interface: { [name]: iface } } }
    const areas = parseOspfAreas(protocols, 'ospf')
    return hasNeighborsByAreaMethod(areas[0], areas, parseOspfInterfaces(protocols, 'ospf'), passiveByDefault)
  }
  const networks = { '1': { network: ['192.0.2.0/24'] } }
  expect(hasNeighbors(networks)).toBe(true)
  expect(hasNeighbors(networks, {}, true)).toBe(false)
  expect(hasNeighbors(networks, { passive: { disable: {} } }, true)).toBe(true)
  expect(hasNeighbors({ '1': {} })).toBe(false)
  expect(hasNeighbors({ '1': {} }, { area: '0.0.0.1' })).toBe(true)
  expect(hasNeighbors({ '1': {} }, { area: '2' })).toBe(false)
  expect(hasNeighbors({ '1': {} }, { area: '1', passive: {} })).toBe(false)
  expect(hasNeighbors({ '1': {} }, { area: '1', authentication: { md5: {} } })).toBe(false)
  expect(hasNeighbors({ '1': {} }, { area: '1' }, false, 'lo')).toBe(false)
  const link = { 'virtual-link': { '192.0.2.2': {} } }
  expect(hasNeighbors({ '0': {}, '1': link })).toBe(true)
  expect(hasNeighbors({ '1': link, '2': {} })).toBe(false)
})

it('warns about the deletion of an interface only if neighbors are at stake', () => {
  const warn = (node: object, version: 'ospf' | 'ospfv3' = 'ospf', passiveByDefault = false) => {
    const [iface] = parseOspfInterfaces({ [version]: { interface: { eth1: node } } }, version)
    const warning = ospfInterfaceWarning(iface, version, passiveByDefault)
    return warning && (warning.includes('are gone') ? 'lost' : 'can be lost')
  }
  // The area has the network, so OSPF goes on there.
  expect(warn({ cost: '10' })).toBeUndefined()
  expect(warn({ area: '0' })).toBe('lost')
  expect(warn({ area: '0', passive: {} })).toBeUndefined()
  expect(warn({ 'dead-interval': '20' })).toBe('can be lost')
  expect(warn({ authentication: { md5: {} } })).toBe('can be lost')
  expect(warn({ passive: { disable: {} } }, 'ospf', true)).toBe('lost')
  expect(warn({ area: '0' }, 'ospf', true)).toBeUndefined()
  expect(warn({ 'dead-interval': '20' }, 'ospfv3')).toBeUndefined()
  expect(warn({ area: '0' }, 'ospfv3')).toBe('lost')
})
