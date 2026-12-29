import { expect, it } from 'vitest'
import { igmpInterfacesError, igmpProxyToOps, newIgmpInterface, parseIgmpProxy } from './igmpProxyForm'

const PROXY = {
  'igmp-proxy': {
    'disable-quickleave': {},
    disable: {},
    interface: {
      eth0: { role: 'upstream', 'alt-subnet': ['203.0.113.0/24', '198.51.100.0/24'] },
      eth1: {},
      eth2: { role: 'downstream', threshold: '2', whitelist: '239.0.0.0/8' },
    },
  },
}
const path = (...rest: string[]) => ['protocols', 'igmp-proxy', ...rest]
const named = (name: string, role = '') => ({ ...newIgmpInterface(role), name })

it('queues nothing for an unchanged proxy', () => {
  const proxy = parseIgmpProxy(PROXY)
  expect(proxy).toMatchObject({ enabled: true, disabled: true, noQuickleave: true })
  expect(igmpProxyToOps(proxy, proxy)).toEqual([])
  expect(parseIgmpProxy({})).toEqual({ enabled: false, disabled: false, noQuickleave: false, interfaces: [] })
})

it('creates it from the empty entries of the form', () => {
  const start = { interfaces: [newIgmpInterface('upstream'), newIgmpInterface()], noQuickleave: false }
  expect(igmpProxyToOps(start, start)).toEqual([])
  expect(igmpProxyToOps(start, { ...start, interfaces: [named('eth0', 'upstream'), named('eth1')] })).toEqual([
    { op: 'set', path: path('interface', 'eth0', 'role'), value: 'upstream' },
    { op: 'set', path: path('interface', 'eth1') },
  ])
})

it('changes and removes interfaces', () => {
  const proxy = parseIgmpProxy(PROXY)
  const [eth0, eth1] = proxy.interfaces
  expect(igmpProxyToOps(proxy, { interfaces: [{ ...eth0, altSubnets: ['0.0.0.0/0'] }, eth1], noQuickleave: false })).toEqual([
    { op: 'delete', path: path('interface', 'eth2') },
    { op: 'set', path: path('interface', 'eth0', 'alt-subnet'), value: '0.0.0.0/0', additive: true },
    { op: 'delete', path: path('interface', 'eth0', 'alt-subnet'), value: '203.0.113.0/24' },
    { op: 'delete', path: path('interface', 'eth0', 'alt-subnet'), value: '198.51.100.0/24' },
    { op: 'delete', path: path('disable-quickleave') },
  ])
})

it('needs exactly one interface to the provider and another one', () => {
  expect(igmpInterfacesError([named('eth0', 'upstream'), named('eth1')])).toBeUndefined()
  expect(igmpInterfacesError([named('eth0'), named('eth1')])).toMatch(/has to lead/)
  expect(igmpInterfacesError([named('eth0', 'upstream'), named('eth1', 'upstream')])).toMatch(/Only one/)
  expect(igmpInterfacesError([named('eth0', 'upstream')])).toMatch(/Add an interface/)
})
