import { expect, it } from 'vitest'
import {
  adminGroupToOps,
  blankTeInterface,
  freeBit,
  isAnnounced,
  isAnnouncedInVrf,
  parseAdminGroups,
  parseTeInterfaces,
  teInterfaceToOps,
  trafficEngineeringProblems,
} from './trafficEngineeringForm'

const te = (...rest: string[]) => ['protocols', 'traffic-engineering', ...rest]
const PROTOCOLS = {
  'traffic-engineering': {
    'admin-group': { SLOW: { 'bit-position': '0' }, FAST: { 'bit-position': '2' } },
    interface: {
      eth1: { metric: '10', 'max-bandwidth': '1000', 'max-reservable-bandwidth': '800', 'admin-group': ['SLOW', 'FAST'] },
      eth2: { 'admin-group': 'GONE' },
    },
  },
}

it('leaves everything as it is without a change', () => {
  for (const iface of parseTeInterfaces(PROTOCOLS)) expect(teInterfaceToOps(iface, { ...iface })).toEqual([])
  for (const group of parseAdminGroups(PROTOCOLS)) expect(adminGroupToOps(group, { ...group })).toEqual([])
})

it('changes and adds entries', () => {
  const [eth1] = parseTeInterfaces(PROTOCOLS)
  expect(teInterfaceToOps(eth1, { ...eth1, metric: '', groups: ['FAST'] })).toEqual([
    { op: 'delete', path: te('interface', 'eth1', 'metric') },
    { op: 'delete', path: te('interface', 'eth1', 'admin-group'), value: 'SLOW' },
  ])
  expect(teInterfaceToOps(undefined, { ...blankTeInterface(), name: 'eth3' })).toEqual([
    { op: 'set', path: te('interface', 'eth3') },
  ])
  const groups = parseAdminGroups(PROTOCOLS)
  expect(freeBit(groups)).toBe('1')
  expect(freeBit(Array.from({ length: 32 }, (_, i) => ({ name: `g${i}`, bit: String(i) })))).toBe('')
})

it('says what is missing', () => {
  expect(trafficEngineeringProblems(PROTOCOLS)).toEqual(["Interface eth2 is in the admin group GONE, which doesn't exist."])
  expect(isAnnounced(PROTOCOLS)).toBe(false)
  expect(isAnnounced({ ospf: { 'mpls-te': { 'router-address': '10.0.0.1' } } })).toBe(false)
  expect(isAnnounced({ ospf: { 'mpls-te': { enable: {} } } })).toBe(true)
  const isis = { 'traffic-engineering': { enable: {} } }
  expect(isAnnounced({ isis })).toBe(true)
  expect(isAnnouncedInVrf({ name: { red: { protocols: { isis } }, blue: {} } })).toBe(true)
  expect(isAnnouncedInVrf({ name: { blue: {} } })).toBe(false)
})
