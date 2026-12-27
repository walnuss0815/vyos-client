import { describe, expect, it } from 'vitest'
import {
  blankOspfArea,
  blankOspfDefaultRoute,
  blankOspfInterface,
  ospfAreaIdError,
  ospfAreaToOps,
  ospfInterfaceToOps,
  ospfSettingsToOps,
  parseOspf,
  parseOspfAreas,
  parseOspfInterfaces,
} from './ospfForm'

describe('settings', () => {
  const PATH = ['protocols', 'ospf']

  it('reads the distances of each version', () => {
    const protocols = { ospfv3: { distance: { global: '90', ospfv3: { external: '95' } } } }
    expect(parseOspf(protocols, 'ospfv3')).toMatchObject({ enabled: true, distance: '90', distanceExternal: '95' })
    expect(parseOspf(protocols, 'ospf')).toMatchObject({ enabled: false, distance: '' })
  })

  it('knows that an empty node announces a default route', () => {
    const before = parseOspf({ ospf: { 'default-information': { originate: {} } } }, 'ospf')
    expect(before.defaultRoute.active).toBe(true)
    expect(ospfSettingsToOps('ospf', before, { ...before, defaultRoute: blankOspfDefaultRoute() })).toEqual([
      { op: 'delete', path: [...PATH, 'default-information', 'originate'] },
    ])
  })

  it('keeps announcing it when an option goes', () => {
    const before = parseOspf({ ospf: { 'default-information': { originate: { always: {} } } } }, 'ospf')
    const after = { ...before, defaultRoute: { ...before.defaultRoute, always: false } }
    expect(ospfSettingsToOps('ospf', before, after)).toEqual([
      { op: 'delete', path: [...PATH, 'default-information', 'originate', 'always'] },
    ])
  })

  it('leaves no empty distance behind', () => {
    const before = parseOspf({ ospf: { distance: { ospf: { external: '95' } } } }, 'ospf')
    expect(ospfSettingsToOps('ospf', before, { ...before, distanceExternal: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'distance', 'ospf'] },
    ])
  })
})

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
      ranges: [{ prefix: '192.0.0.0/16', notAdvertise: false, cost: '', substitute: '' }],
    }
    expect(ospfAreaToOps('ospf', '1', undefined, after)).toEqual([
      { op: 'set', path: [...PATH, 'network'], value: '192.0.2.0/24', additive: true },
      { op: 'set', path: [...PATH, 'area-type', 'nssa'] },
      { op: 'set', path: [...PATH, 'area-type', 'nssa', 'translate'], value: 'always' },
      { op: 'set', path: [...PATH, 'range', '192.0.0.0/16'] },
    ])
    expect(ospfAreaToOps('ospf', '1', undefined, blankOspfArea())).toEqual([{ op: 'set', path: PATH }])
  })

  it('replaces the type, without options that the new one does not have', () => {
    const before = parse({ 'area-type': { nssa: { translate: 'always', 'no-summary': {} } } })
    expect(before).toMatchObject({ type: 'nssa', translate: 'always', noSummary: true })
    expect(ospfAreaToOps('ospf', '1', before, { ...before, type: 'stub' })).toEqual([
      { op: 'delete', path: [...PATH, 'area-type'] },
      { op: 'set', path: [...PATH, 'area-type', 'stub'] },
      { op: 'set', path: [...PATH, 'area-type', 'stub', 'no-summary'] },
    ])
    expect(ospfAreaToOps('ospf', '1', before, { ...before, type: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'area-type'] },
    ])
  })

  it('changes an option of the type', () => {
    const before = parse({ 'area-type': { stub: { 'default-cost': '5' } } })
    expect(ospfAreaToOps('ospf', '1', before, { ...before, defaultCost: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'area-type', 'stub', 'default-cost'] },
    ])
  })

  it('uses only options that OSPFv3 has', () => {
    const after = { ...blankOspfArea(), type: 'nssa', defaultCost: '5', translate: 'always', originateDefault: true }
    const path = ['protocols', 'ospfv3', 'area', '1', 'area-type', 'nssa']
    expect(ospfAreaToOps('ospfv3', '1', undefined, after)).toEqual([
      { op: 'set', path },
      { op: 'set', path: [...path, 'default-information-originate'] },
    ])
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
      ospfInterfaceToOps('ospf', 'eth1', before, {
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
    expect(ospfInterfaceToOps('ospf', 'eth1', before, after)).toEqual([
      { op: 'delete', path: AUTH },
      { op: 'set', path: [...AUTH, 'plaintext-password'], value: 'secret' },
    ])
    expect(ospfInterfaceToOps('ospf', 'eth1', before, { ...before, authentication: 'null' })).toEqual([
      { op: 'delete', path: AUTH },
      { op: 'set', path: [...AUTH, 'null'] },
    ])
    expect(ospfInterfaceToOps('ospf', 'eth1', before, { ...before, authentication: '' })).toEqual([
      { op: 'delete', path: AUTH },
    ])
  })

  it('keeps a password that is left blank', () => {
    const before = parse({ authentication: { 'plaintext-password': '••' }, cost: '5' })
    expect(before.hasPassword).toBe(true)
    expect(ospfInterfaceToOps('ospf', 'eth1', before, { ...before, cost: '6' })).toEqual([
      { op: 'set', path: [...PATH, 'cost'], value: '6' },
    ])
  })

  it('does not show an exception from the default as passive', () => {
    const before = parse({ passive: { disable: {} } })
    expect(before.passive).toBe(false)
    expect(ospfInterfaceToOps('ospf', 'eth1', before, before)).toEqual([])
    expect(ospfInterfaceToOps('ospf', 'eth1', before, { ...before, passive: true })).toEqual([
      { op: 'set', path: [...PATH, 'passive'] },
      { op: 'delete', path: [...PATH, 'passive', 'disable'] },
    ])
  })

  it('adds an interface without any options', () => {
    expect(ospfInterfaceToOps('ospf', 'eth1', undefined, blankOspfInterface())).toEqual([{ op: 'set', path: PATH }])
  })
})
