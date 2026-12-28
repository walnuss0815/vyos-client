import { expect, it } from 'vitest'
import { loginPath } from './systemLoginForm'
import { blankLoginServer, parseRemoteLogin, remoteLoginToOps, serversError } from './systemRemoteLoginForm'

const SYSTEM = {
  login: {
    radius: {
      server: { '192.0.2.9': { key: '••••••••', priority: '10' } },
      'source-address': ['192.0.2.1', '2001:db8::1'],
      'security-mode': 'mandatory',
    },
    tacacs: { server: { '192.0.2.8': { disable: {} } }, 'source-address': '192.0.2.1', timeout: '5' },
  },
}
const radius = parseRemoteLogin(SYSTEM, 'radius')
const tacacs = parseRemoteLogin(SYSTEM, 'tacacs')

it('reads both kinds, without the keys', () => {
  expect(radius).toMatchObject({ enabled: true, mode: 'mandatory', sourceAddresses: ['192.0.2.1', '2001:db8::1'] })
  expect(radius.servers[0]).toMatchObject({ address: '192.0.2.9', key: undefined, priority: '10', isSet: { key: true } })
  expect(tacacs).toMatchObject({ sourceAddress: '192.0.2.1', timeout: '5' })
  expect(tacacs.servers[0]).toMatchObject({ disabled: true, isSet: { key: false } })
  expect(parseRemoteLogin({}, 'radius').enabled).toBe(false)
})

it('queues only what changed', () => {
  expect(remoteLoginToOps('radius', radius, radius)).toEqual([])
  expect(remoteLoginToOps('tacacs', tacacs, tacacs)).toEqual([])
  const added = { ...blankLoginServer(), address: '192.0.2.10', key: 'secret' }
  expect(remoteLoginToOps('radius', radius, { ...radius, mode: '', servers: [...radius.servers, added] })).toEqual([
    { op: 'set', path: loginPath('radius', 'server', '192.0.2.10', 'key'), value: 'secret' },
    { op: 'delete', path: loginPath('radius', 'security-mode') },
  ])
  // TACACS+ has a single address, which a new one replaces.
  expect(remoteLoginToOps('tacacs', tacacs, { ...tacacs, sourceAddress: '192.0.2.2' })).toEqual([
    { op: 'set', path: loginPath('tacacs', 'source-address'), value: '192.0.2.2' },
  ])
})

it('checks the servers like VyOS', () => {
  const servers = (n: number, values = {}) => Array.from({ length: n }, () => ({ ...blankLoginServer(), ...values }))
  expect(serversError('radius', [])).toBe('Add a server.')
  expect(serversError('radius', servers(2, { disabled: true }))).toMatch(/must not be disabled/)
  expect(serversError('radius', servers(9))).toMatch(/at most 8/)
  expect(serversError('radius', servers(2, { timeout: '26' }))).toMatch(/50 seconds/)
  expect(serversError('tacacs', servers(2, { timeout: '26' }))).toBeUndefined()
  expect(serversError('radius', servers(8))).toBeUndefined()
})
