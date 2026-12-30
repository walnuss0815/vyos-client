import { expect, it } from 'vitest'
import { nextKeyId } from './authenticationKeys'
import { changesOspfPassword, parseOspfInterfaces } from './ospfForm'
import { changesRipPassword, parseRipInterfaces } from './ripForm'

it('suggests an ID after all others', () => {
  const next = (...ids: string[]) => nextKeyId(ids.map((id) => ({ id })))
  expect(next()).toBe('1')
  expect(next('2')).toBe('3')
  expect(next('1', '7', '')).toBe('8')
  expect(next('254')).toBe('255')
  expect(next('1', '2', '255')).toBe('3')
  expect(next('4', '999')).toBe('5')
})

it('knows which new key is used at once', () => {
  const key = { password: 'x', 'md5-key': 'x' }
  const [rip] = parseRipInterfaces({ rip: { interface: { eth1: { authentication: { md5: { '2': key, '5': key } } } } } }, 'rip')
  const [ospf] = parseOspfInterfaces(
    { ospf: { interface: { eth1: { authentication: { md5: { 'key-id': { '2': key, '5': key } } } } } } },
    'ospf',
  )
  const added = (id: string) => [{ id: '2', key: undefined }, { id: '5', key: undefined }, { id, key: 'new' }]
  // RIP signs with the lowest ID, and OSPF with the key that was added last.
  expect(['1', '3', '6', ''].map((id) => changesRipPassword(rip, { ...rip, keys: added(id) }))).toEqual([true, false, false, false])
  expect(['1', '3', '6', ''].map((id) => changesOspfPassword(ospf, { ...ospf, keys: added(id) }))).toEqual([true, true, true, false])
  expect(changesOspfPassword(ospf, ospf)).toBe(false)
  expect(changesOspfPassword(ospf, { ...ospf, keys: ospf.keys.slice(1) })).toBe(true)
  expect(changesOspfPassword(ospf, { ...ospf, authentication: 'null' })).toBe(true)
  expect(changesOspfPassword({ ...ospf, authentication: 'null' }, { ...ospf, authentication: 'null' })).toBe(false)
})
