import { describe, expect, it } from 'vitest'
import {
  blankWireguardPeer,
  deviceConfigText,
  deviceFileName,
  nextPort,
  parseWireguardPeers,
  peerOps,
  wireguardFormat,
  wireguardPath,
} from './wireguardForm'
import { wireguardPeerState } from './wireguardState'

const WG0 = wireguardPath('wg0')
const PHONE = [...WG0, 'peer', 'phone']

describe('interface', () => {
  const node = {
    address: '10.10.0.1/24',
    port: '51820',
    'private-key': '••••••••',
    fwmark: '7',
    'max-dns-retry': '5',
    'per-client-thread': {},
    ip: { 'adjust-mss': '1300' },
    peer: { phone: {} },
  }

  it('reads the options, but never the key', () => {
    const values = wireguardFormat.parse(node)
    expect(values).toMatchObject({
      addresses: ['10.10.0.1/24'],
      port: '51820',
      fwmark: '7',
      maxDnsRetry: '5',
      perClientThread: true,
      mssIpv4: '1300',
      privateKey: undefined,
      isSet: { privateKey: true },
    })
    expect(wireguardFormat.toOps(WG0, values, { ...values })).toEqual([])
    expect(wireguardFormat.toOps(WG0, values, { ...values, port: '', privateKey: 'new' })).toEqual([
      { op: 'delete', path: [...WG0, 'port'] },
      { op: 'set', path: [...WG0, 'private-key'], value: 'new' },
    ])
  })

  it('suggests a free port', () => {
    expect(nextPort([])).toBe('51820')
    expect(nextPort([{ port: '51821' }, { port: '51820' }, { port: '' }])).toBe('51822')
  })
})

describe('peers', () => {
  const [phone] = parseWireguardPeers({
    peer: {
      phone: {
        'public-key': 'key',
        'preshared-key': '••••••••',
        'allowed-ips': ['10.10.0.2/32', 'fd00::2/128'],
        address: '192.0.2.7',
        port: '51820',
        'persistent-keepalive': '25',
        disable: {},
        description: 'Alice',
      },
    },
  })

  it('reads the options, but not the preshared key', () => {
    expect(phone).toEqual({
      name: 'phone',
      description: 'Alice',
      disabled: true,
      publicKey: 'key',
      presharedKey: undefined,
      allowedIps: ['10.10.0.2/32', 'fd00::2/128'],
      endpoint: '192.0.2.7',
      port: '51820',
      keepalive: '25',
      isSet: { presharedKey: true },
    })
    expect(peerOps('wg0', phone, { ...phone })).toEqual([])
  })

  it('replaces an address by a host name', () => {
    expect(peerOps('wg0', phone, { ...phone, endpoint: 'phone.example.com' })).toEqual([
      { op: 'delete', path: [...PHONE, 'address'] },
      { op: 'set', path: [...PHONE, 'host-name'], value: 'phone.example.com' },
    ])
    expect(peerOps('wg0', phone, { ...phone, endpoint: 'fe80::1%eth0' })).toEqual([
      { op: 'set', path: [...PHONE, 'address'], value: 'fe80::1%eth0' },
    ])
  })

  it('removes the preshared key and adds a peer in one go', () => {
    expect(peerOps('wg0', phone, { ...phone, presharedKey: null })).toEqual([
      { op: 'delete', path: [...PHONE, 'preshared-key'] },
    ])
    expect(
      peerOps('wg0', undefined, { ...blankWireguardPeer, name: 'phone', publicKey: 'key', allowedIps: ['10.10.0.2/32'] }),
    ).toEqual([
      { op: 'set', path: [...PHONE, 'public-key'], value: 'key' },
      { op: 'set', path: [...PHONE, 'allowed-ips'], value: '10.10.0.2/32', additive: true },
    ])
  })
})

describe('configuration for a device', () => {
  const config = {
    privateKey: 'private',
    addresses: ['10.10.0.2/32', 'fd00::2/128'],
    dns: [],
    publicKey: 'public',
    endpoint: 'vpn.example.com',
    port: '51820',
    networks: ['0.0.0.0/0', '::/0'],
    keepalive: '',
  }

  it('has only what is set', () => {
    expect(deviceConfigText(config)).toBe(
      '[Interface]\nPrivateKey = private\nAddress = 10.10.0.2/32, fd00::2/128\n\n' +
        '[Peer]\nPublicKey = public\nAllowedIPs = 0.0.0.0/0, ::/0\nEndpoint = vpn.example.com:51820\n',
    )
    const full = { ...config, dns: ['10.10.0.1'], presharedKey: 'shared', endpoint: '2001:db8::1', keepalive: '25' }
    expect(deviceConfigText(full)).toBe(
      '[Interface]\nPrivateKey = private\nAddress = 10.10.0.2/32, fd00::2/128\nDNS = 10.10.0.1\n\n' +
        '[Peer]\nPublicKey = public\nPresharedKey = shared\nAllowedIPs = 0.0.0.0/0, ::/0\n' +
        'Endpoint = [2001:db8::1]:51820\nPersistentKeepalive = 25\n',
    )
  })

  it('has a file name that the apps accept', () => {
    expect(deviceFileName('phone')).toBe('phone.conf')
    expect(deviceFileName("Alice/phone-of-the-family")).toBe('Alice-phone-of-.conf')
  })
})

describe('state', () => {
  const waiting = { endpoint: '', keepalive: '' }
  const connecting = { endpoint: '192.0.2.7', keepalive: '25' }
  it.each([
    [waiting, 180, 'connected'],
    [waiting, 181, 'idle'],
    [waiting, undefined, 'never'],
    [connecting, 180, 'connected'],
    [connecting, 200, 'idle'],
    [connecting, 206, 'down'],
    [connecting, undefined, 'down'],
    [{ ...connecting, keepalive: '' }, undefined, 'never'],
    [{ ...connecting, endpoint: '' }, 9999, 'idle'],
  ])('of %j after %s seconds is %s', (peer, lastHandshakeSeconds, state) => {
    expect(wireguardPeerState(peer, { publicKey: 'key', lastHandshakeSeconds })).toBe(state)
  })
})
