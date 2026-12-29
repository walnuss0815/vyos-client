import { describe, expect, it } from 'vitest'
import { mappingErrors, vxlanErrors, vxlanFormat, vxlanMissing, vxlanMtuError, vxlanProblems, type VxlanValues } from './vxlanForm'

const PATH = ['interfaces', 'vxlan', 'vxlan0']
const vxlan = (values: Partial<VxlanValues & { name: string }> = {}) => ({ ...vxlanFormat.blank, name: 'vxlan0', ...values })

describe('vxlanFormat', () => {
  it('reads and queues the options and VLANs', () => {
    const before = vxlanFormat.parse({
      remote: ['192.0.2.1', '192.0.2.2'],
      parameters: { external: {}, ip: { ttl: '32' } },
      'vlan-to-vni': { '10': { vni: '10010', description: 'Office' }, '20-22': { vni: '20-22' } },
    })
    expect(before).toMatchObject({ remotes: ['192.0.2.1', '192.0.2.2'], external: true, ttl: '32', gbp: false })
    const after = {
      ...before,
      ttl: '',
      noLearning: true,
      mappings: [{ vlan: '10', vni: '10011', description: '' }, { vlan: '30', vni: '30', description: '' }],
    }
    expect(vxlanFormat.toOps(PATH, before, after)).toEqual([
      { op: 'delete', path: [...PATH, 'parameters', 'ip', 'ttl'] },
      { op: 'set', path: [...PATH, 'parameters', 'nolearning'] },
      { op: 'delete', path: [...PATH, 'vlan-to-vni', '20-22'] },
      { op: 'set', path: [...PATH, 'vlan-to-vni', '10', 'vni'], value: '10011' },
      { op: 'delete', path: [...PATH, 'vlan-to-vni', '10', 'description'] },
      { op: 'set', path: [...PATH, 'vlan-to-vni', '30', 'vni'], value: '30' },
    ])
  })
})

it('needs a number, and one side', () => {
  expect(vxlanMissing(vxlan())).toEqual({ vni: 'Enter a number.', remotes: expect.stringMatching(/^Enter the other side/) })
  expect(vxlanMissing(vxlan({ external: true, sourceInterface: 'eth1' }))).toEqual({})
})

it.each<[string, Partial<VxlanValues>, keyof VxlanValues, RegExp | undefined]>([
  ['a number of its own with external', { external: true, vni: '5' }, 'vni', /Not possible together/],
  ['the number of another one', { vni: '7', remotes: ['192.0.2.9'] }, 'vni', /vxlan7 already has/],
  ['the same number with another port', { vni: '7', port: '4790', remotes: ['192.0.2.9'] }, 'vni', undefined],
  ['the same number over IPv6', { vni: '7', remotes: ['2001:db8::9'] }, 'vni', undefined],
  ['mixed families', { remotes: ['192.0.2.9', '2001:db8::9'] }, 'remotes', /both sides/],
  ['a source of another family', { source: '2001:db8::1', group: '239.0.0.1' }, 'source', /both sides/],
  ['a group without interface', { group: '239.0.0.1' }, 'sourceInterface', /needs an interface/],
  ['a group and a remote', { group: '239.0.0.1', remotes: ['192.0.2.9'] }, 'group', /Not possible together/],
  ['a group that is none', { group: '10.0.0.1', sourceInterface: 'eth1' }, 'group', /multicast address/],
  ['a group', { group: 'ff05::1', sourceInterface: 'eth1' }, 'group', undefined],
  ['a filter without external', { vniFilter: true }, 'vniFilter', /Only possible/],
  ['GPE without external', { gpe: true }, 'gpe', /Only possible/],
  ['GPE and GBP', { gpe: true, gbp: true, external: true }, 'gpe', /Not possible together/],
  ['a flow label for IPv4', { flowLabel: '0x12', remotes: ['192.0.2.9'] }, 'flowLabel', /IPv6/],
  ['a flow label for IPv6', { flowLabel: '0x12', remotes: ['2001:db8::9'] }, 'flowLabel', undefined],
])('checks %s', (_, values, field, error) => {
  const errors = vxlanErrors(vxlan(values), [vxlan({ name: 'vxlan7', vni: '7', remotes: ['192.0.2.1'] })])
  if (error) expect(errors[field]).toMatch(error)
  else expect(errors[field]).toBeUndefined()
})

it('knows how large the packets can be', () => {
  const mtuOf = (name: string) => (name === 'eth1' ? 1500 : undefined)
  expect(vxlanMtuError(vxlan({ sourceInterface: 'eth1' }), mtuOf)).toMatch(/^Enter at most 1450\. eth1 has 1500/)
  expect(vxlanMtuError(vxlan({ sourceInterface: 'eth1', mtu: '1450' }), mtuOf)).toBeUndefined()
  expect(vxlanMtuError(vxlan({ sourceInterface: 'eth1', mtu: '1450', remotes: ['2001:db8::1'] }), mtuOf)).toMatch(/1430/)
  expect(vxlanMtuError(vxlan({ sourceInterface: 'eth9' }), mtuOf)).toBeUndefined()
  expect(vxlanMtuError(vxlan(), mtuOf)).toBeUndefined()
  expect(vxlanMtuError(vxlan({ mtu: '1100' }), mtuOf)).toMatch(/1200/)
})

it.each([
  ['10', '10010', {}],
  ['10-12', '10010-10012', {}],
  ['10-12', '10010-10011', { vni: /as many numbers/ }],
  ['10-12', '10010', { vni: /as many numbers/ }],
  ['12-10', '1', { vlan: /range like/ }],
  ['4095', '1', { vlan: /4094/ }],
  ['49-51', '1-3', { vlan: /Already/ }],
  ['1', '499-501', { vni: /Already|as many/ }],
])('checks the VLAN %s with the number %s', (vlan, vni, expected) => {
  const errors = mappingErrors([{ vlan, vni, description: '' }, { vlan: '50', vni: '500', description: '' }], 0)
  expect(Object.keys(errors).filter((key) => errors[key as 'vlan'])).toEqual(Object.keys(expected))
  for (const [key, error] of Object.entries(expected)) expect(errors[key as 'vlan']).toMatch(error)
})

it('finds what VyOS rejects about all of them together', () => {
  const mappings = [{ vlan: '10', vni: '10', description: '' }]
  const tree = { bridge: { br0: { member: { interface: { vxlan1: {} } } } } }
  expect(vxlanProblems([vxlan({ mappings })], tree)).toEqual([expect.stringMatching(/^vxlan0 has VLANs .* Add it to a bridge/)])
  expect(vxlanProblems([vxlan({ name: 'vxlan1', mappings })], tree)).toEqual([])

  const external = vxlan({ external: true })
  const other = vxlan({ name: 'vxlan1', vni: '5' })
  expect(vxlanProblems([external], {})).toEqual([])
  expect(vxlanProblems([external, other], {})).toEqual([expect.stringMatching(/^With several VXLAN interfaces/)])
  expect(vxlanProblems([{ ...external, vniFilter: true }, other], {})).toHaveLength(1)
  const second = vxlan({ name: 'vxlan2', external: true, vniFilter: true, port: '4790' })
  expect(vxlanProblems([{ ...external, vniFilter: true }, other, second], {})).toEqual([])

  expect(vxlanProblems([vxlan({ gbp: true }), other], {})).toEqual(["vxlan0 uses groups, but vxlan1 doesn't. Give one of them another port."])
  expect(vxlanProblems([vxlan({ gbp: true, port: '4790' }), other], {})).toEqual([])
})

const [v4, v6] = [{ remotes: ['192.0.2.1'] }, { remotes: ['2001:db8::1'] }]
it.each<[string, Partial<VxlanValues>, Partial<VxlanValues>, boolean]>([
  ['the same family', v4, v4, true],
  ['different families', v4, v6, false],
  ['both families', { source: '192.0.2.1', external: true, vniFilter: true }, v6, true],
  ['interfaces in different VRFs', { ...v4, sourceInterface: 'eth1' }, { ...v4, sourceInterface: 'eth2.5' }, false],
  ['interfaces in one VRF', { ...v4, sourceInterface: 'eth1' }, { ...v4, sourceInterface: 'eth3' }, true],
  ['one interface in no VRF', { ...v4, sourceInterface: 'eth1' }, { ...v4, sourceInterface: 'eth2' }, true],
  ['one without an interface', { ...v4, sourceInterface: 'eth1' }, v4, true],
])('knows whether groups on the same port are a problem with %s', (_, first, second, isProblem) => {
  const ethernet = { eth1: { vrf: 'red' }, eth2: { vif: { '5': { vrf: 'blue' } } }, eth3: { vrf: 'red' } }
  const problems = vxlanProblems([vxlan({ ...first, gbp: true }), vxlan({ ...second, name: 'vxlan1' })], { ethernet })
  expect(problems.some((problem) => problem.includes('uses groups'))).toBe(isProblem)
})
