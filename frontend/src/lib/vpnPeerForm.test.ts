import { describe, expect, it } from 'vitest'
import { blankPeer, blankTunnel, parsePeers, peerToOps } from './vpnPeerForm'

const VPN = {
  ipsec: {
    'site-to-site': {
      peer: {
        branch: {
          'remote-address': ['203.0.113.1', 'branch.example.com'],
          'local-address': '192.0.2.1',
          'ike-group': 'IKE',
          'default-esp-group': 'ESP',
          authentication: {
            mode: 'x509',
            ppk: { id: 'q1', required: {} },
            x509: { certificate: 'router', passphrase: '••••', 'ca-certificate': 'root' },
          },
          tunnel: {
            '1': { local: { prefix: '192.168.1.0/24', port: '443' }, remote: { prefix: '10.0.0.0/24' } },
            '10': { disable: {} },
            '2': { protocol: 'tcp' },
          },
        },
        routed: {
          'dhcp-interface': 'eth0',
          authentication: { mode: 'rsa', rsa: { 'local-key': 'own', 'remote-key': 'theirs' } },
          vti: { bind: 'vti0', 'traffic-selector': { local: { prefix: '192.168.1.0/24' } } },
        },
      },
    },
  },
}
const PEER = ['vpn', 'ipsec', 'site-to-site', 'peer', 'branch']
const ROUTED = ['vpn', 'ipsec', 'site-to-site', 'peer', 'routed']
const [branch, routed] = parsePeers(VPN)

describe('parsePeers', () => {
  it('reads addresses, certificates, tunnels and VTI interfaces, but no secrets', () => {
    expect(branch).toMatchObject({
      name: 'branch',
      remoteAddresses: ['203.0.113.1', 'branch.example.com'],
      authMode: 'x509',
      ppkId: 'q1',
      ppkRequired: true,
      x509: { certificate: 'router', passphrase: undefined, caCertificates: ['root'], isSet: { passphrase: true } },
      isSet: { dhcpInterface: false },
    })
    expect(branch.tunnels.map((tunnel) => tunnel.number)).toEqual(['1', '2', '10'])
    expect(branch.tunnels[0]).toEqual({
      ...blankTunnel('1'),
      localPrefixes: ['192.168.1.0/24'],
      localPort: '443',
      remotePrefixes: ['10.0.0.0/24'],
    })
    expect(routed).toMatchObject({
      rsa: { localKey: 'own', remoteKey: 'theirs' },
      vtiInterface: 'vti0',
      vtiLocalPrefixes: ['192.168.1.0/24'],
      isSet: { dhcpInterface: true },
    })
    expect(parsePeers(undefined)).toEqual([])
  })
})

describe('peerToOps', () => {
  it('queues nothing without a change', () => {
    expect(peerToOps(branch, branch)).toEqual([])
    expect(peerToOps(routed, routed)).toEqual([])
  })

  it('adds a peer with its tunnels in one go', () => {
    const peer = {
      ...blankPeer(),
      name: 'branch',
      remoteAddresses: ['203.0.113.1'],
      localAddress: '192.0.2.1',
      ikeGroup: 'IKE',
      espGroup: 'ESP',
      authMode: 'pre-shared-secret',
      tunnels: [{ ...blankTunnel('1'), localPrefixes: ['192.168.1.0/24'], remotePrefixes: ['10.0.0.0/24'] }],
    }
    expect(peerToOps(undefined, peer)).toEqual([
      { op: 'set', path: [...PEER, 'remote-address'], value: '203.0.113.1', additive: true },
      { op: 'set', path: [...PEER, 'local-address'], value: '192.0.2.1' },
      { op: 'set', path: [...PEER, 'ike-group'], value: 'IKE' },
      { op: 'set', path: [...PEER, 'default-esp-group'], value: 'ESP' },
      { op: 'set', path: [...PEER, 'authentication', 'mode'], value: 'pre-shared-secret' },
      { op: 'set', path: [...PEER, 'tunnel', '1', 'local', 'prefix'], value: '192.168.1.0/24', additive: true },
      { op: 'set', path: [...PEER, 'tunnel', '1', 'remote', 'prefix'], value: '10.0.0.0/24', additive: true },
    ])
  })

  it('removes the certificate and its passphrase together with the method', () => {
    expect(peerToOps(branch, { ...branch, authMode: 'pre-shared-secret' })).toEqual([
      { op: 'set', path: [...PEER, 'authentication', 'mode'], value: 'pre-shared-secret' },
      { op: 'delete', path: [...PEER, 'authentication', 'x509'] },
    ])
  })

  it('changes from a certificate to keys', () => {
    const rsa = { ...branch.rsa, localKey: 'own', remoteKey: 'theirs', passphrase: 'secret' }
    expect(peerToOps(branch, { ...branch, authMode: 'rsa', rsa })).toEqual([
      { op: 'set', path: [...PEER, 'authentication', 'mode'], value: 'rsa' },
      { op: 'delete', path: [...PEER, 'authentication', 'x509'] },
      { op: 'set', path: [...PEER, 'authentication', 'rsa', 'local-key'], value: 'own' },
      { op: 'set', path: [...PEER, 'authentication', 'rsa', 'remote-key'], value: 'theirs' },
      { op: 'set', path: [...PEER, 'authentication', 'rsa', 'passphrase'], value: 'secret' },
    ])
  })

  it('leaves no empty nodes that VyOS would still count', () => {
    expect(peerToOps(branch, { ...branch, ppkId: '', ppkRequired: false })).toEqual([
      { op: 'delete', path: [...PEER, 'authentication', 'ppk'] },
    ])
    expect(peerToOps(routed, { ...routed, vtiInterface: '', vtiLocalPrefixes: [] })).toEqual([
      { op: 'delete', path: [...ROUTED, 'vti'] },
    ])
    const [first, ...others] = branch.tunnels
    expect(
      peerToOps(branch, { ...branch, tunnels: [{ ...first, localPrefixes: [], localPort: '' }, ...others] }),
    ).toEqual([{ op: 'delete', path: [...PEER, 'tunnel', '1', 'local'] }])
  })
})
