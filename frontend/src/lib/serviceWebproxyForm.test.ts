import { describe, expect, it } from 'vitest'
import {
  hasNoParent,
  isOpenToInternet,
  newPeer,
  parseWebproxy,
  peerAddressTwice,
  safePortError,
  sslPortError,
  webproxyToOps,
} from './serviceWebproxyForm'

const PATH = ['service', 'webproxy']
const LOGIN = [...PATH, 'authentication']
const NODE = {
  'listen-address': { '192.168.1.1': { 'disable-transparent': {} }, '10.0.0.1': { port: '8080' } },
  'cache-size': '0',
  'cache-peer': { office: { address: '192.0.2.8', type: 'sibling' } },
  authentication: {
    method: 'ldap',
    ldap: { server: 'ldap.example.com', 'base-dn': 'dc=example', 'bind-dn': 'cn=x', password: '••••••••' },
  },
}
const before = parseWebproxy(NODE)

describe('webproxyToOps', () => {
  it('queues nothing without a change, and never the masked password', () => {
    expect(webproxyToOps(before, { ...before })).toEqual([])
    expect(before.password).toBeUndefined()
    expect(before.isSet.password).toBe(true)
  })

  it('changes addresses, other proxies and the password', () => {
    expect(
      webproxyToOps(before, {
        ...before,
        listen: [before.listen[0], { ...before.listen[1], disableTransparent: true }],
        peers: [],
        password: 'new',
        cacheSize: '',
      }),
    ).toEqual([
      { op: 'set', path: [...PATH, 'listen-address', before.listen[1].address, 'disable-transparent'] },
      { op: 'delete', path: [...PATH, 'cache-size'] },
      { op: 'delete', path: [...PATH, 'cache-peer', 'office'] },
      { op: 'set', path: [...LOGIN, 'ldap', 'password'], value: 'new' },
    ])
  })

  it('removes all settings of the login with it', () => {
    expect(webproxyToOps(before, { ...before, method: '', realm: 'x' })).toEqual([{ op: 'delete', path: LOGIN }])
    const blank = parseWebproxy(undefined)
    expect(webproxyToOps(blank, { ...blank, server: 'left over' })).toEqual([])
  })
})

it('tells whether the internet may reach the proxy', () => {
  const open = (address: string) => isOpenToInternet({ listen: [{ address, port: '', disableTransparent: true }] })
  expect(['0.0.0.0', '203.0.113.1', '2001:db8::1', '192.168.1.1', 'fd00::1', ''].map(open)).toEqual([
    true,
    true,
    true,
    false,
    false,
    false,
  ])
})

it('finds other proxies that keep Squid from working', () => {
  const peer = (values: object) => ({ ...newPeer(), address: '192.0.2.8', ...values })
  expect(peerAddressTwice(peer({}), [peer({}), peer({ httpPort: '3129' })])).toBe(true)
  expect(peerAddressTwice(peer({}), [peer({}), peer({ options: 'no-query name=b' })])).toBe(false)
  expect(peerAddressTwice(peer({ address: '' }), [peer({ address: '' }), peer({ address: '' })])).toBe(false)
  expect(hasNoParent({ peers: [peer({ type: 'sibling' })] })).toBe(true)
  expect(hasNoParent({ peers: [peer({ type: 'sibling' }), peer({})] })).toBe(false)
  expect(hasNoParent({ peers: [] })).toBe(false)
})

it('only accepts ports that VyOS does', () => {
  expect(['25', '80', '1025', '0', 'x'].map((port) => safePortError(port) === undefined)).toEqual([
    true,
    false,
    false,
    false,
    false,
  ])
  expect(['8443', '443', '70000'].map((port) => sslPortError(port) === undefined)).toEqual([true, false, false])
})
