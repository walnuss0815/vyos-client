import { expect, it } from 'vitest'
import { geneveErrors, geneveFormat, geneveMissing } from './geneveForm'
import { l2tpv3Errors, l2tpv3Format, l2tpv3Missing, type L2tpv3Values } from './l2tpv3Form'
import { sourceUserError } from './overlayForm'
import { anycastError, modeError, pseudoEthernetFormat } from './pseudoEthernetForm'
import { cableProblems, peerError, virtualEthernetFormat } from './virtualEthernetForm'

const PATH = (type: string, name: string) => ['interfaces', type, name]

it('checks a GENEVE interface', () => {
  const values = { ...geneveFormat.blank, name: 'gnv0', vni: '10', remote: '192.0.2.1' }
  expect(geneveMissing(geneveFormat.blank)).toEqual({ vni: 'Enter a number.', remote: expect.any(String) })
  expect(geneveErrors(values, [{ ...values, name: 'gnv1' }]).vni).toMatch(/gnv1 already has/)
  expect(geneveErrors(values, [{ ...values, name: 'gnv1', port: '6082' }]).vni).toBeUndefined()
  expect(geneveErrors({ ...values, vni: '16777215' }, []).vni).toMatch(/16777214/)
  expect(geneveErrors({ ...values, flowLabel: 'inherit' }, []).flowLabel).toMatch(/hexadecimal/)
})

const l2tp = (values: Partial<L2tpv3Values & { name: string }> = {}) => ({
  ...l2tpv3Format.blank,
  name: 'l2tpeth0',
  source: '192.0.2.1',
  remote: '192.0.2.2',
  tunnelId: '1',
  peerTunnelId: '2',
  sessionId: '10',
  peerSessionId: '20',
  ...values,
})

it('checks the numbers of L2TPv3 interfaces', () => {
  expect(Object.values(l2tpv3Missing(l2tpv3Format.blank)).filter(Boolean)).toHaveLength(6)
  expect(Object.values(l2tpv3Errors(l2tp(), [])).filter(Boolean)).toEqual([])
  const other = l2tp({ name: 'l2tpeth1' })
  expect(l2tpv3Errors(l2tp(), [other]).sessionId).toBe('l2tpeth1 already has this number.')
  expect(l2tpv3Errors(l2tp({ sessionId: '11' }), [other])).toMatchObject({ sessionId: undefined, tunnelId: undefined })
  expect(l2tpv3Errors(l2tp({ sessionId: '11', remote: '192.0.2.3' }), [other]).tunnelId).toMatch(/other settings/)
  expect(l2tpv3Errors(l2tp({ tunnelId: '5' }), [other]).sourcePort).toBe('l2tpeth1 already uses this port. Choose another one.')
  expect(l2tpv3Errors(l2tp({ tunnelId: '5', sourcePort: '5001' }), [other]).sourcePort).toBeUndefined()
  expect(l2tpv3Errors(l2tp({ tunnelId: '5', encapsulation: 'ip' }), [other]).sourcePort).toBeUndefined()
  expect(l2tpv3Errors(l2tp({ remote: '2001:db8::1' }), []).source).toMatch(/both sides/)
  expect(l2tpv3Errors(l2tp({ tunnelId: '429496730' }), []).tunnelId).toMatch(/429496729/)
})

it('checks a pseudo-Ethernet interface', () => {
  const values = { ...pseudoEthernetFormat.blank, name: 'peth0', sourceInterface: 'eth1' }
  expect(modeError(values, [{ ...values, name: 'peth1' }])).toBeUndefined()
  expect(modeError(values, [{ ...values, name: 'peth1', mode: 'passthru' }])).toMatch(/peth1 is on the same/)
  expect(modeError({ ...values, mode: 'passthru' }, [{ ...values, name: 'peth1', sourceInterface: 'eth2' }])).toBeUndefined()
  expect(anycastError({ ...values, anycastGateway: true })).toMatch(/bridge/)
  expect(anycastError({ ...values, anycastGateway: true, sourceInterface: 'br0.10' })).toMatch(/MAC address/)
  expect(anycastError({ ...values, anycastGateway: true, sourceInterface: 'br0', mac: '00:00:5e:00:01:01' })).toBeUndefined()
})

it('finds who else uses an interface', () => {
  const tree = { macsec: { macsec0: { 'source-interface': 'eth1' } } }
  expect(sourceUserError('eth1', 'peth0', tree, ['macsec'])).toBe('macsec0 already uses eth1.')
  expect(sourceUserError('eth1', 'macsec0', tree, ['macsec'])).toBeUndefined()
  expect(sourceUserError('', 'peth0', { macsec: { macsec0: {} } }, ['macsec'])).toBeUndefined()
})

it('adds both ends of a virtual cable at once', () => {
  const { blank, toOps } = virtualEthernetFormat
  const [veth0, veth1] = ['veth0', 'veth1'].map((name) => PATH('virtual-ethernet', name))
  const after = { ...blank, peer: 'veth1', addresses: ['10.0.0.1/30'] }
  expect(toOps(veth0, undefined, after)).toEqual([
    { op: 'set', path: [...veth0, 'peer-name'], value: 'veth1' },
    { op: 'set', path: [...veth0, 'address'], value: '10.0.0.1/30', additive: true },
    { op: 'set', path: [...veth1, 'peer-name'], value: 'veth0' },
  ])
  expect(toOps(veth0, after, { ...after, description: 'x' })).toEqual([{ op: 'set', path: [...veth0, 'description'], value: 'x' }])
})

it('finds ends that do not belong together', () => {
  const end = (name: string, peer: string) => ({ ...virtualEthernetFormat.blank, name, peer })
  expect(peerError('veth0', 'veth0', [])).toMatch(/another name/)
  expect(peerError('eth1', 'veth0', [])).toMatch(/like veth1/)
  expect(peerError('veth1', 'veth0', [end('veth1', 'veth5')])).toBe('veth1 is already connected to veth5.')
  expect(peerError('veth1', 'veth0', [end('veth1', 'veth0')])).toBeUndefined()
  expect(cableProblems([end('veth0', 'veth1'), end('veth1', 'veth0')])).toEqual([])
  expect(cableProblems([end('veth1', 'veth0')])).toEqual([
    'veth1 is still connected to veth0. Delete veth1 too, or add veth0 again.',
  ])
  expect(cableProblems([end('veth0', 'veth1'), end('veth1', '')])).toHaveLength(2)
})
