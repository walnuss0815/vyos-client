import { describe, expect, it } from 'vitest'
import {
  acceptsRoutes,
  blankOpenvpn,
  blankOpenvpnClient,
  fingerprintError,
  isInBridge,
  listensOn,
  missingFields,
  openvpnClientOps,
  openvpnErrors,
  openvpnFormat,
  openvpnPath,
  parseOpenvpnClients,
  showsOption,
  withMode,
  withSharedSecret,
  type OpenvpnContext,
  type OpenvpnValues,
} from './openvpnForm'
import { openvpnKeyError, openvpnKeyOps } from './openvpnKeyForm'
import { openvpnState } from './openvpnState'

const VTUN0 = openvpnPath('vtun0')
const context: OpenvpnContext = { inBridge: false, others: [], protectedCertificates: [] }

const SERVER = {
  mode: 'server',
  'local-port': '1194',
  tls: { certificate: 'router', 'ca-certificate': 'office', 'crypt-key': 'start' },
  server: {
    subnet: ['10.8.0.0/24', 'fd08::/64'],
    'push-route': { '192.168.1.0/24': {}, '192.168.2.0/24': { metric: '5' } },
    mfa: { totp: { digits: '6' } },
    client: { alice: { ip: '10.8.0.9' } },
  },
  'replace-default-route': {},
  mtu: '1400',
  unknown: 'kept',
}
const CLIENT = {
  mode: 'client',
  'remote-host': 'vpn.example.com',
  tls: { 'ca-certificate': ['office'] },
  authentication: { username: '••••••••', password: '••••••••' },
}
const SITE = {
  mode: 'site-to-site',
  'local-address': { '10.9.0.1': { 'subnet-mask': '255.255.255.0' }, 'fd09::1': {} },
  'remote-address': ['10.9.0.2', 'fd09::2'],
  'device-type': 'tap',
  tls: { role: 'active', certificate: 'router', 'peer-fingerprint': 'aa' },
  encryption: { 'data-ciphers-fallback': 'aes256gcm' },
}

const parsed = (node: unknown) => openvpnFormat.parse(node)
const change = (node: unknown, changed: Partial<OpenvpnValues>) => {
  const before = parsed(node)
  return openvpnFormat.toOps(VTUN0, before, { ...before, ...changed })
}

describe('openvpnFormat', () => {
  it('reads an interface, and queues nothing without a change', () => {
    expect(parsed(SERVER)).toMatchObject({
      mode: 'server',
      cas: ['office'],
      subnets: ['10.8.0.0/24', 'fd08::/64'],
      pushRoutes: [
        { network: '192.168.1.0/24', metric: '' },
        { network: '192.168.2.0/24', metric: '5' },
      ],
      totp: true,
      totpDigits: '6',
      redirectAll: true,
      redirectLocal: '',
      mtu: '1400',
    })
    expect(parsed(SITE)).toMatchObject({ localAddresses: ['10.9.0.1', 'fd09::1'], subnetMask: '255.255.255.0' })
    for (const node of [SERVER, CLIENT, SITE]) expect(change(node, {})).toEqual([])
  })

  it('never has the login in the form, and removes it as a whole', () => {
    expect(JSON.stringify(parsed(CLIENT))).not.toContain('•')
    expect(change(CLIENT, { password: 'new' })).toEqual([
      { op: 'set', path: [...VTUN0, 'authentication', 'password'], value: 'new' },
    ])
    expect(change(CLIENT, { username: null, password: null })).toEqual([{ op: 'delete', path: [...VTUN0, 'authentication'] }])
  })

  it('takes the mask along to another address', () => {
    expect(change(SITE, { localAddresses: ['10.9.0.7', 'fd09::1'] })).toEqual([
      { op: 'delete', path: [...VTUN0, 'local-address', '10.9.0.1'] },
      { op: 'set', path: [...VTUN0, 'local-address', '10.9.0.7', 'subnet-mask'], value: '255.255.255.0' },
    ])
  })

  it('leaves no node behind that VyOS misunderstands', () => {
    expect(change(SERVER, { totp: false, totpDigits: '', redirectAll: false })).toEqual([
      { op: 'delete', path: [...VTUN0, 'replace-default-route'] },
      { op: 'delete', path: [...VTUN0, 'server', 'mfa'] },
    ])
  })
})

describe('withMode', () => {
  it('drops what the new mode rejects, and the clients', () => {
    const before = parsed(SERVER)
    const after = { ...withMode(before, 'client'), remoteHosts: ['192.0.2.1'] }
    expect(openvpnFormat.toOps(VTUN0, before, after)).toEqual([
      { op: 'set', path: [...VTUN0, 'mode'], value: 'client' },
      { op: 'delete', path: [...VTUN0, 'local-port'] },
      { op: 'set', path: [...VTUN0, 'remote-host'], value: '192.0.2.1', additive: true },
      { op: 'delete', path: [...VTUN0, 'replace-default-route'] },
      { op: 'delete', path: [...VTUN0, 'server'] },
    ])
  })

  it('removes the login of a client', () => {
    const before = parsed(CLIENT)
    expect(openvpnFormat.toOps(VTUN0, before, withMode(before, 'server'))).toContainEqual({
      op: 'delete',
      path: [...VTUN0, 'authentication'],
    })
  })

  it('switches between certificates and a shared secret', () => {
    const before = parsed({ ...SITE, 'device-type': 'tun' })
    const secret = { ...withSharedSecret(before, true), sharedSecret: 'office' }
    const ops = openvpnFormat.toOps(VTUN0, before, secret)
    expect(ops).toContainEqual({ op: 'delete', path: [...VTUN0, 'tls'] })
    expect(ops).toContainEqual({ op: 'set', path: [...VTUN0, 'encryption', 'cipher'], value: 'aes256' })
    expect(missingFields(secret, context)).toMatchObject({ certificate: undefined, cas: undefined, role: undefined })
    expect(missingFields(withSharedSecret(before, true), context).sharedSecret).toMatch(/Choose a key/)
    expect(withSharedSecret(secret, false)).toMatchObject({ sharedSecret: '', cipher: '', fallbackCipher: 'aes256gcm' })
  })

  it('still shows what another mode has while it has a value', () => {
    expect(showsOption({ ...blankOpenvpn, mode: 'client' }, 'topology')).toBe(false)
    expect(showsOption({ ...blankOpenvpn, mode: 'client', topology: 'subnet' }, 'topology')).toBe(true)
    expect(showsOption({ ...parsed(CLIENT), mode: 'server' }, 'username')).toBe(true)
    expect(showsOption(blankOpenvpn, 'rawOptions')).toBe(false)
  })
})

const missingOf = (values: Partial<OpenvpnValues>, inBridge = false) =>
  Object.entries(missingFields({ ...blankOpenvpn, ...values }, { ...context, inBridge }))
    .filter(([, error]) => error)
    .map(([key]) => key)
const errorOf = (key: keyof ReturnType<typeof openvpnErrors>, values: Partial<OpenvpnValues>, more = {}) =>
  openvpnErrors({ ...blankOpenvpn, ...values }, { ...context, ...more })[key]

describe('checks', () => {
  it('knows what each mode needs', () => {
    expect(missingOf({})).toEqual(['mode'])
    expect(missingOf({ mode: 'server' })).toEqual(['subnets', 'certificate', 'cas'])
    expect(missingOf({ mode: 'server', deviceType: 'tap' }, true)).toEqual(['certificate', 'cas'])
    expect(missingOf({ mode: 'client' })).toEqual(['remoteHosts', 'cas'])
    expect(missingOf({ mode: 'site-to-site' })).toEqual(['localAddresses', 'remoteAddresses', 'certificate', 'cas', 'role'])
    expect(missingOf({ mode: 'site-to-site', deviceType: 'tap', localAddresses: ['10.9.0.1'], role: 'active' })).toEqual([
      'subnetMask',
      'certificate',
      'cas',
    ])
    expect(missingOf({ mode: 'client', remoteHosts: ['a'], cas: ['b'], username: 'alice' })).toEqual(['password'])
    expect(missingOf({ ...parsed(CLIENT), username: null })).toEqual(['username'])
  })

  it('knows what does not go together', () => {
    expect(errorOf('protocol', { role: 'active', protocol: 'tcp-passive' })).toMatch(/active role/)
    expect(errorOf('localPort', { protocol: 'tcp-active', localPort: '1' })).toMatch(/Remove it/)
    expect(errorOf('localHost', { localHost: 'fd00::1', ipVersion: 'ipv4' })).toBe('Enter an IPv4 address.')
    expect(errorOf('remoteHosts', { remoteHosts: ['example.com', 'fd00::1'], ipVersion: 'ipv4' })).toMatch(/Only IPv4/)
    expect(errorOf('localAddresses', { localAddresses: ['10.9.0.1', 'fd09::1'], remoteAddresses: ['10.9.0.2'] })).toMatch(/IPv6/)
    expect(errorOf('remoteAddresses', { localAddresses: ['10.9.0.1'], remoteAddresses: ['10.9.0.1'] })).toMatch(/different/)
    expect(errorOf('subnets', { subnets: ['10.8.0.0/30'] })).toMatch(/29/)
    expect(errorOf('subnets', { subnets: ['10.8.0.0/30'], deviceType: 'tap' })).toBeUndefined()
    expect(errorOf('poolStop', { poolStart: '10.8.0.9', poolStop: '10.8.0.2' })).toMatch(/after/)
    expect(errorOf('poolStop', { poolStart: '10.8.0.2', poolStop: '10.8.0.9', subnets: ['fd08::/64'] })).toMatch(/IPv6/)
    expect(errorOf('authKey', { authKey: 'a', cryptKey: 'b' })).toMatch(/one of the two/)
    expect(errorOf('certificate', { certificate: 'a' }, { protectedCertificates: ['a'] })).toMatch(/passphrase/)
    expect(errorOf('offload', { offload: true, dataCiphers: ['aes256'] })).toMatch(/aes256gcm/)
  })

  it('checks the keepalive like VyOS', () => {
    expect(errorOf('keepaliveFailures', { mode: 'server', keepaliveFailures: '1' })).toMatch(/at least 2/)
    expect(errorOf('keepaliveFailures', { mode: 'server', keepaliveInterval: '0', keepaliveFailures: '1' })).toBeUndefined()
    expect(errorOf('keepaliveFailures', { mode: 'server', keepaliveInterval: '600', keepaliveFailures: '100' })).toMatch(/43200/)
    expect(errorOf('keepaliveFailures', { mode: 'site-to-site', keepaliveInterval: '600', keepaliveFailures: '100' })).toBeUndefined()
  })

  it('finds another interface on the same port', () => {
    const others = [{ ...blankOpenvpn, name: 'vtun1', mode: 'server' }]
    expect(errorOf('localPort', { mode: 'server' }, { others })).toBe('vtun1 already uses this port.')
    expect(errorOf('localPort', { mode: 'server', localPort: '1194', protocol: 'tcp-passive' }, { others })).toBeUndefined()
    expect(errorOf('localPort', { mode: 'client' }, { others })).toBeUndefined()
    const elsewhere = [{ ...others[0], localHost: '192.0.2.1' }]
    expect(errorOf('localPort', { mode: 'server', localHost: '192.0.2.2' }, { others: elsewhere })).toBeUndefined()
  })

  it('checks a fingerprint', () => {
    expect(fingerprintError(Array(32).fill('8B').join(':'))).toBeUndefined()
    expect(fingerprintError('8B:5F')).toMatch(/32 pairs/)
  })
})

it('says where others connect, and who can get routes', () => {
  expect(listensOn(parsed(SERVER))).toBe('UDP port 1194')
  expect(listensOn({ ...blankOpenvpn, mode: 'server', protocol: 'tcp-passive', localPort: '443' })).toBe('TCP port 443')
  expect(listensOn(parsed(CLIENT))).toBeUndefined()
  expect(acceptsRoutes(parsed(CLIENT))).toBe(true)
  expect(acceptsRoutes({ ...parsed(CLIENT), rawOptions: ['--route-nopull'] })).toBe(false)
  expect(acceptsRoutes(parsed(SERVER))).toBe(false)
  expect(isInBridge('vtun0', { bridge: { br0: { member: { interface: { vtun0: {} } } } } })).toBe(true)
})

it('changes the settings of a client', () => {
  const [alice] = parseOpenvpnClients({ openvpn: { vtun0: SERVER, vtun1: CLIENT } })
  expect(alice).toMatchObject({ server: 'vtun0', name: 'alice', addresses: ['10.8.0.9'], disabled: false })
  const path = [...VTUN0, 'server', 'client', 'alice']
  expect(openvpnClientOps('vtun0', alice, { ...alice, addresses: ['10.8.0.7'], disabled: true })).toEqual([
    { op: 'set', path: [...path, 'disable'] },
    { op: 'set', path: [...path, 'ip'], value: '10.8.0.7', additive: true },
    { op: 'delete', path: [...path, 'ip'], value: '10.8.0.9' },
  ])
  expect(openvpnClientOps('vtun0', undefined, { ...blankOpenvpnClient, name: 'alice' })).toEqual([{ op: 'set', path }])
})

it('only claims to know a state that VyOS knows', () => {
  const label = (mode: string, up: boolean, persistent = false) => openvpnState({ mode, persistent }, up).label
  expect(label('client', true)).toBe('Connected')
  expect(label('client', false)).toBe('Not connected')
  expect(label('client', true, true)).toBe('Unknown')
  expect(label('site-to-site', true)).toBe('Unknown')
  expect(label('site-to-site', false)).toBe('Not running')
  expect(label('server', true)).toBe('Running')
})

it('stores a key as VyOS wants it', () => {
  const hex = '0123456789abcdef'.repeat(32)
  const file = `#\n# 2048 bit OpenVPN static key\n#\n-----BEGIN OpenVPN Static key V1-----\n${hex.match(/.{32}/g)!.join('\n')}\n-----END OpenVPN Static key V1-----\n`
  const path = ['pki', 'openvpn', 'shared-secret', 'office']
  expect(openvpnKeyError(file)).toBeUndefined()
  expect(openvpnKeyError(file.replaceAll('\n', ''))).toBeUndefined()
  expect(openvpnKeyError('abc')).toMatch(/whole file/)
  expect(openvpnKeyOps('office', undefined, { key: file, version: '' })).toEqual([{ op: 'set', path: [...path, 'key'], value: hex }])
  expect(openvpnKeyOps('office', { name: 'office', hasKey: true, version: '1' }, { key: undefined, version: '' })).toEqual([
    { op: 'delete', path: [...path, 'version'] },
  ])
})
