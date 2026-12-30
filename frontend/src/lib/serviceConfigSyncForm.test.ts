import { describe, expect, it } from 'vitest'
import {
  configSyncPath,
  configSyncToOps,
  parseConfigSync,
  SECTION_GROUPS,
  sectionWarnings,
  VRRP_PAIR_SECTIONS,
  withoutCoveredAreas,
} from './serviceConfigSyncForm'

const section = (...rest: string[]) => configSyncPath('section', ...rest)
const parse = (sections: object) =>
  parseConfigSync({ mode: 'load', secondary: { address: '192.0.2.2', key: '••••••••' }, section: sections })

describe('config sync', () => {
  it('reads the sections, and never the key', () => {
    const sync = parse({ firewall: {}, system: { 'time-zone': {}, conntrack: {} }, interfaces: {} })
    expect(sync.sections).toEqual(['firewall', 'interfaces', 'system conntrack', 'system time-zone'])
    expect(sync).toMatchObject({ key: undefined, hasKey: true })
  })

  it('deletes an area with its last part, or VyOS would copy all of it', () => {
    const sync = parse({ firewall: {}, interfaces: { ethernet: {}, bridge: {} } })
    expect(configSyncToOps(sync, { ...sync, sections: ['firewall'] })).toEqual([
      { op: 'delete', path: section('interfaces') },
    ])
    expect(configSyncToOps(sync, { ...sync, sections: ['firewall', 'interfaces bridge'] })).toEqual([
      { op: 'delete', path: section('interfaces', 'ethernet') },
    ])
  })

  it('replaces a whole area with a part of it', () => {
    const sync = parse({ interfaces: {} })
    const sections = withoutCoveredAreas(['interfaces', 'interfaces bridge', 'firewall'])
    expect(sections).toEqual(['interfaces bridge', 'firewall'])
    expect(configSyncToOps(sync, { ...sync, sections })).toEqual([
      { op: 'set', path: section('interfaces', 'bridge') },
      { op: 'set', path: section('firewall') },
    ])
    expect(configSyncToOps(sync, { ...sync, sections: ['firewall'] })).toEqual([
      { op: 'set', path: section('firewall') },
      { op: 'delete', path: section('interfaces') },
    ])
  })

  it('warns about what can only exist once, but not about the safe choice', () => {
    expect(sectionWarnings(VRRP_PAIR_SECTIONS)).toEqual([])
    expect(sectionWarnings(['interfaces bridge', 'system login', 'vpn'])).toHaveLength(3)
    expect(sectionWarnings(['service']).join()).toMatch(/config sync.*DHCP/s)
    for (const section of ['protocols static', 'protocols failover', 'vrf', 'protocols']) {
      expect(sectionWarnings([section]).join()).toMatch(/default route/)
    }
    expect(sectionWarnings(['vrf']).join()).toMatch(/DHCP server: if a VRF has one/)
    expect(sectionWarnings(['vrf', 'service']).join()).toMatch(/DHCP server: both routers/)
    expect(sectionWarnings(['pki']).join()).toMatch(/HTTPS API or a VPN/)
    expect(sectionWarnings(['protocols mpls']).join()).toMatch(/router IDs/)
  })

  it('offers all parts once', () => {
    const all = SECTION_GROUPS.flatMap(({ sections }) => sections)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toHaveLength(68)
    expect(all).toEqual(expect.arrayContaining(VRRP_PAIR_SECTIONS))
  })
})
