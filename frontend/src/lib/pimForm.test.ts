import { expect, it } from 'vitest'
import {
  groupRangeError,
  isGroup,
  joinError,
  newPimInterface,
  parsePim,
  parsePimInterfaces,
  pimInterfaceToOps,
  pimSettingsToOps,
  queryIntervalProblem,
  rpGroupsError,
  type PimInterface,
} from './pimForm'

const FULL = {
  pim: {
    interface: {
      eth0: {},
      eth1: { igmp: {} },
      eth2: {
        bfd: { profile: 'fast' },
        'dr-priority': '7',
        hello: '5',
        'no-bsm': {},
        'no-unicast-bsm': {},
        passive: {},
        'source-address': '192.0.2.1',
        igmp: {
          disable: {},
          version: '2',
          'query-interval': '60',
          'query-max-response-time': '50',
          join: { '239.1.1.1': {}, '232.1.1.1': { 'source-address': ['192.0.2.8', '192.0.2.9'] } },
        },
      },
    },
    rp: { address: { '192.0.2.1': { group: ['239.0.0.0/8', '238.0.0.0/8'] } }, 'keep-alive-timer': '200' },
    ecmp: { rebalance: {} },
    igmp: { 'watermark-warning': '500' },
    'join-prune-interval': '65',
    'keep-alive-timer': '99',
    'no-v6-secondary': {},
    packets: '5',
    'register-accept-list': { 'prefix-list': 'SENDERS' },
    'register-suppress-time': '65',
    'spt-switchover': { 'infinity-and-beyond': { 'prefix-list': 'SHARED' } },
    ssm: { 'prefix-list': 'SSM' },
  },
  pim6: {
    interface: {
      eth0: {},
      eth1: {
        mld: { interval: '60', 'last-member-query-count': '3', version: '1', join: { 'ff35::1': { source: '2001:db8::8' } }, 'max-response-time': '5000' },
      },
      eth2: { mld: { disable: {} } },
    },
    rp: { address: { '2001:db8::1': { group: 'ff00::/8', 'prefix-list6': 'GROUPS' } } },
  },
}
const [eth0, eth1, eth2] = parsePimInterfaces(FULL, 'pim')
const [v6eth0, v6eth1, v6eth2] = parsePimInterfaces(FULL, 'pim6')
const pim = parsePim(FULL, 'pim')
const path = (...rest: string[]) => ['protocols', 'pim', ...rest]
const path6 = (...rest: string[]) => ['protocols', 'pim6', ...rest]

it('queues nothing for what is unchanged', () => {
  for (const version of ['pim', 'pim6'] as const) {
    const settings = parsePim(FULL, version)
    expect(settings.enabled).toBe(true)
    expect(pimSettingsToOps(version, settings, settings)).toEqual([])
    for (const iface of parsePimInterfaces(FULL, version)) expect(pimInterfaceToOps(version, iface, iface)).toEqual([])
    expect(parsePim({}, version)).toMatchObject({ enabled: false, rendezvousPoints: [] })
  }
  expect(pim).toMatchObject({ ecmpRebalance: true, sharedTreeList: 'SHARED', ssmList: 'SSM', groupWarning: '500', rpKeepAlive: '200' })
  expect(eth2).toMatchObject({ bfdProfile: 'fast', responseTime: '50', joins: [{ sources: [] }, { sources: ['192.0.2.8', '192.0.2.9'] }] })
  expect(v6eth1).toMatchObject({ queryInterval: '60', lastQueries: '3', joins: [{ group: 'ff35::1', sources: ['2001:db8::8'] }] })
})

it('knows that IGMP is off by default, and MLD on', () => {
  expect([eth0, eth1, eth2].map(({ membership }) => membership)).toEqual([false, true, false])
  expect([v6eth0, v6eth1, v6eth2].map(({ membership }) => membership)).toEqual([true, true, false])
  const change = (iface: PimInterface, membership: boolean) => ({ ...iface, membership })
  expect(pimInterfaceToOps('pim', eth0, change(eth0, true))).toEqual([{ op: 'set', path: path('interface', 'eth0', 'igmp') }])
  expect(pimInterfaceToOps('pim', eth1, change(eth1, false))).toEqual([
    { op: 'set', path: path('interface', 'eth1', 'igmp', 'disable') },
  ])
  expect(pimInterfaceToOps('pim', eth2, change(eth2, true))).toEqual([
    { op: 'delete', path: path('interface', 'eth2', 'igmp', 'disable') },
  ])
  expect(pimInterfaceToOps('pim6', v6eth0, change(v6eth0, false))).toEqual([
    { op: 'set', path: path6('interface', 'eth0', 'mld', 'disable') },
  ])
  expect(pimInterfaceToOps('pim6', v6eth2, change(v6eth2, true))).toEqual([
    { op: 'delete', path: path6('interface', 'eth2', 'mld', 'disable') },
  ])
})

it('adds interfaces', () => {
  const added = (values: Partial<PimInterface>): PimInterface => ({ ...newPimInterface(), name: 'eth3', ...values })
  const at = path('interface', 'eth3')
  expect(pimInterfaceToOps('pim', undefined, added({}))).toEqual([{ op: 'set', path: [...at, 'igmp'] }])
  expect(pimInterfaceToOps('pim', undefined, added({ membership: false }))).toEqual([{ op: 'set', path: at }])
  // Without `disable`, the version would switch IGMP on.
  expect(pimInterfaceToOps('pim', undefined, added({ membership: false, membershipVersion: '2' }))).toEqual([
    { op: 'set', path: [...at, 'igmp', 'disable'] },
    { op: 'set', path: [...at, 'igmp', 'version'], value: '2' },
  ])
  expect(pimInterfaceToOps('pim6', undefined, added({}))).toEqual([{ op: 'set', path: path6('interface', 'eth3') }])
  expect(
    pimInterfaceToOps('pim6', undefined, added({ queryInterval: '60', joins: [{ group: 'ff35::1', sources: ['2001:db8::8'] }] })),
  ).toEqual([
    { op: 'set', path: path6('interface', 'eth3', 'mld', 'interval'), value: '60' },
    { op: 'set', path: path6('interface', 'eth3', 'mld', 'join', 'ff35::1', 'source'), value: '2001:db8::8', additive: true },
  ])
})

it('removes options of an interface', () => {
  expect(pimInterfaceToOps('pim', eth2, { ...eth2, bfd: false, responseTime: '', joins: [eth2.joins[1]] })).toEqual([
    { op: 'delete', path: path('interface', 'eth2', 'igmp', 'query-max-response-time') },
    { op: 'delete', path: path('interface', 'eth2', 'bfd') },
    { op: 'delete', path: path('interface', 'eth2', 'igmp', 'join', eth2.joins[0].group) },
  ])
})

it('deletes nodes that VyOS rejects or misunderstands when they are empty', () => {
  const bare = { ...pim, rendezvousPoints: [], ssmList: '', registerList: '', groupWarning: '', ecmp: false, stayOnSharedTree: false }
  expect(pimSettingsToOps('pim', pim, bare)).toEqual(
    ['ssm', 'register-accept-list', 'ecmp', 'spt-switchover', 'igmp', 'rp'].map((node) => ({ op: 'delete', path: path(node) })),
  )
  expect(pimSettingsToOps('pim', pim, { ...pim, ecmpRebalance: false, sharedTreeList: '' })).toEqual([
    { op: 'delete', path: path('ecmp', 'rebalance') },
    { op: 'delete', path: path('spt-switchover', 'infinity-and-beyond', 'prefix-list') },
  ])
})

it('changes rendezvous points', () => {
  const second = { address: '192.0.2.2', groups: ['237.0.0.0/8'], prefixList: '' }
  expect(pimSettingsToOps('pim', pim, { ...pim, rendezvousPoints: [second] })).toEqual([
    { op: 'delete', path: path('rp', 'address', '192.0.2.1') },
    { op: 'set', path: path('rp', 'address', '192.0.2.2', 'group'), value: '237.0.0.0/8', additive: true },
  ])
  expect(rpGroupsError([second, { ...second, address: '192.0.2.3' }], 1)).toMatch(/237.0.0.0\/8 belongs to another/)
  expect(rpGroupsError([second, { ...second, groups: [] }], 1)).toMatch(/Enter the groups/)
  expect(rpGroupsError([second], 0)).toBeUndefined()
})

it('checks groups', () => {
  expect(groupRangeError('224.0.0.0/4', 'pim')).toBeUndefined()
  expect(groupRangeError('239.1.0.0/16', 'pim')).toBeUndefined()
  expect(groupRangeError('ff15::/16', 'pim6')).toBeUndefined()
  expect(groupRangeError('224.0.0.0/3', 'pim')).toMatch(/in 224.0.0.0\/4/)
  expect(groupRangeError('10.0.0.0/8', 'pim')).toMatch(/in 224.0.0.0\/4/)
  expect(groupRangeError('fe00::/7', 'pim6')).toMatch(/in ff00::\/8/)
  expect(groupRangeError('239.1.1.1', 'pim')).toMatch(/prefix/)

  const error = (group: string, version: 'pim' | 'pim6' = 'pim') => joinError([{ group, sources: [] }], 0, version)
  expect(error('239.1.1.1')).toBeUndefined()
  expect(error('10.1.1.1')).toBeUndefined()
  expect(isGroup('10.1.1.1')).toBe(false)
  expect(error('224.0.0.5')).toMatch(/stay in their network/)
  expect(error('ff15::1')).toMatch(/IPv4/)
  expect(error('2001:db8::1', 'pim6')).toMatch(/start with ff/)
  expect(joinError([{ group: 'ff15::1', sources: [] }, { group: 'ff15::1', sources: [] }], 1, 'pim6')).toMatch(/Already/)
})

it('compares the interval of the questions with the time to answer', () => {
  const problem = (queryInterval: string, responseTime = '') =>
    queryIntervalProblem({ ...newPimInterface(), queryInterval, responseTime })
  expect(problem('')).toBeUndefined()
  expect(problem('11')).toBeUndefined()
  expect(problem('10')).toMatch(/longer than 10 seconds/)
  expect(problem('10', '90')).toBeUndefined()
})
