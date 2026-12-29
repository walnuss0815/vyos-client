import { describe, expect, it } from 'vitest'
import {
  blankStunnelEntry,
  describeListen,
  describeTarget,
  keyIdError,
  keySecretError,
  listensOnSamePort,
  needsKey,
  parseStunnelEntries,
  stunnelEntryToOps,
} from './serviceStunnelForm'

const PATH = ['service', 'stunnel']
const NODE = {
  server: {
    web: {
      listen: { port: '8443' },
      connect: { address: '192.168.1.20', port: '80' },
      ssl: { certificate: 'web' },
      psk: { office: { id: 'office', secret: '••••••••' } },
    },
  },
  client: {
    out: {
      listen: { address: '127.0.0.1', port: '2525' },
      connect: { address: 'proxy.example.com', port: '3128' },
      protocol: 'connect',
      options: { host: { address: 'a.example.com', port: '443' }, username: '••••••••', password: '••••••••' },
    },
  },
}
const [web] = parseStunnelEntries(NODE, 'server')
const [out] = parseStunnelEntries(NODE, 'client')

describe('stunnelEntryToOps', () => {
  it('queues nothing without a change, and never a masked secret', () => {
    expect(stunnelEntryToOps('server', web, { ...web })).toEqual([])
    expect(stunnelEntryToOps('client', out, { ...out })).toEqual([])
    expect([web.keys[0].secret, out.username, out.password]).toEqual([undefined, undefined, undefined])
  })

  it('adds a client with a login', () => {
    const entry = {
      ...blankStunnelEntry(),
      name: 'mail',
      listenPort: '2525',
      connectPort: '587',
      protocol: 'smtp',
      username: 'bob',
      password: 'pw',
      // Left over from another protocol.
      hostAddress: 'x',
      authentication: 'ntlm',
    }
    expect(stunnelEntryToOps('client', undefined, entry).map(({ path, value }) => [path.slice(4).join(' '), value])).toEqual([
      ['listen port', '2525'],
      ['connect port', '587'],
      ['protocol', 'smtp'],
      ['options username', 'bob'],
      ['options password', 'pw'],
    ])
  })

  it('removes what VyOS rejects with another protocol', () => {
    expect(stunnelEntryToOps('client', out, { ...out, protocol: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'client', 'out', 'protocol'] },
      { op: 'delete', path: [...PATH, 'client', 'out', 'options'] },
    ])
    expect(stunnelEntryToOps('client', out, { ...out, protocol: 'smtp' })).toEqual([
      { op: 'set', path: [...PATH, 'client', 'out', 'protocol'], value: 'smtp' },
      { op: 'delete', path: [...PATH, 'client', 'out', 'options', 'host'] },
    ])
    expect(stunnelEntryToOps('server', web, { ...web, protocol: 'socks', certificate: '' })).toEqual([
      { op: 'set', path: [...PATH, 'server', 'web', 'protocol'], value: 'socks' },
      { op: 'delete', path: [...PATH, 'server', 'web', 'connect'] },
      { op: 'delete', path: [...PATH, 'server', 'web', 'ssl'] },
    ])
  })
})

it('describes entries', () => {
  expect([describeListen(web), describeTarget(web), needsKey(web)]).toEqual(['port 8443', '192.168.1.20:80', false])
  expect(needsKey({ ...web, certificate: '' })).toBe(true)
  expect(describeTarget(out)).toBe('a.example.com:443 through proxy.example.com:3128')
  expect(describeListen({ ...web, listenAddress: 'fd00::1' })).toBe('[fd00::1]:8443')
  expect(describeTarget({ ...web, protocol: 'socks', connectPort: '' })).toBe('as the client asks')
})

it('finds entries on the same port', () => {
  const at = (listenAddress: string, listenPort: string) => ({ ...blankStunnelEntry(), listenAddress, listenPort })
  expect(listensOnSamePort(at('', '2525'), [out])).toBe(out)
  expect(listensOnSamePort(at('192.0.2.1', '2525'), [out])).toBeUndefined()
  expect(listensOnSamePort(at('192.0.2.1', '8443'), [web])).toBe(web)
  expect(listensOnSamePort(at('', '2525'), [{ ...out, queued: 'deleted' }])).toBeUndefined()
})

it('checks keys', () => {
  expect(keySecretError('0123456789abcdef0123456789ABCDEF')).toBeUndefined()
  expect(keySecretError('0123456789abcdef0123456789ABCDEF0')).toMatch('even number')
  expect(keySecretError('1234')).toMatch('at least 32')
  expect(keyIdError('a:b')).toMatch('colon')
})
