import { entryOps, fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child, entriesOf } from './configTree'
import { blankX509, parseX509, x509ToOps, type X509Values } from './vpnAuthForm'
import { ipsecPath } from './vpnIpsecForm'
import type { ConfigOp } from './vyosApi'

export const peerPath = (name: string, ...rest: string[]) => ipsecPath('site-to-site', 'peer', name, ...rest)

/** For the dialog that asks before a peer is deleted. */
export const PEER_WARNING =
  'The tunnels to this peer are cut. If you reach this app through one of them, you lose access.'

export interface PeerTunnel {
  number: string
  disabled: boolean
  /** If it isn't that of the peer. */
  espGroup: string
  protocol: string
  priority: string
  localPrefixes: string[]
  localPort: string
  remotePrefixes: string[]
  remotePort: string
}

type TunnelFields = Omit<PeerTunnel, 'number'>

export const blankTunnel = (number: string): PeerTunnel => ({
  number,
  disabled: false,
  espGroup: '',
  protocol: '',
  priority: '',
  localPrefixes: [],
  localPort: '',
  remotePrefixes: [],
  remotePort: '',
})

const TUNNEL_PATHS: FieldPaths<TunnelFields> = {
  disabled: ['disable'],
  espGroup: ['esp-group'],
  protocol: ['protocol'],
  priority: ['priority'],
  localPrefixes: ['local', 'prefix'],
  localPort: ['local', 'port'],
  remotePrefixes: ['remote', 'prefix'],
  remotePort: ['remote', 'port'],
}

export interface RsaValues {
  /** Names of key pairs. */
  localKey: string
  remoteKey: string
  /** Of the local key. */
  passphrase: Secret
  isSet: { passphrase: boolean }
}

const blankRsa = (): RsaValues => ({ localKey: '', remoteKey: '', passphrase: undefined, isSet: { passphrase: false } })

const RSA_PATHS: FieldPaths<RsaValues> = {
  localKey: ['local-key'],
  remoteKey: ['remote-key'],
  passphrase: ['passphrase'],
}

export interface Peer {
  name: string
  description: string
  disabled: boolean
  remoteAddresses: string[]
  localAddress: string
  connectionType: string
  ikeGroup: string
  espGroup: string
  authMode: string
  localId: string
  remoteId: string
  useX509Id: boolean
  x509: X509Values
  rsa: RsaValues
  ppkId: string
  ppkRequired: boolean
  tunnels: PeerTunnel[]
  vtiInterface: string
  vtiEspGroup: string
  vtiLocalPrefixes: string[]
  vtiRemotePrefixes: string[]
  virtualAddresses: string[]
  reauth: string
  childless: string
  replayWindow: string
  forceUdp: boolean
  /** Takes the place of the local address, and is only in the Config Tree. */
  isSet: { dhcpInterface: boolean }
}

type PeerFields = Omit<Peer, 'name' | 'x509' | 'rsa' | 'tunnels'>

export const blankPeer = (): Peer => ({
  name: '',
  description: '',
  disabled: false,
  remoteAddresses: [],
  localAddress: '',
  connectionType: '',
  ikeGroup: '',
  espGroup: '',
  authMode: '',
  localId: '',
  remoteId: '',
  useX509Id: false,
  x509: blankX509(),
  rsa: blankRsa(),
  ppkId: '',
  ppkRequired: false,
  tunnels: [],
  vtiInterface: '',
  vtiEspGroup: '',
  vtiLocalPrefixes: [],
  vtiRemotePrefixes: [],
  virtualAddresses: [],
  reauth: '',
  childless: '',
  replayWindow: '',
  forceUdp: false,
  isSet: { dhcpInterface: false },
})

const PEER_PATHS: FieldPaths<PeerFields> = {
  description: ['description'],
  disabled: ['disable'],
  remoteAddresses: ['remote-address'],
  localAddress: ['local-address'],
  connectionType: ['connection-type'],
  ikeGroup: ['ike-group'],
  espGroup: ['default-esp-group'],
  authMode: ['authentication', 'mode'],
  localId: ['authentication', 'local-id'],
  remoteId: ['authentication', 'remote-id'],
  useX509Id: ['authentication', 'use-x509-id'],
  ppkId: ['authentication', 'ppk', 'id'],
  ppkRequired: ['authentication', 'ppk', 'required'],
  vtiInterface: ['vti', 'bind'],
  vtiEspGroup: ['vti', 'esp-group'],
  vtiLocalPrefixes: ['vti', 'traffic-selector', 'local', 'prefix'],
  vtiRemotePrefixes: ['vti', 'traffic-selector', 'remote', 'prefix'],
  virtualAddresses: ['virtual-address'],
  reauth: ['ikev2-reauth'],
  childless: ['childless'],
  replayWindow: ['replay-window'],
  forceUdp: ['force-udp-encapsulation'],
}

export function parsePeers(vpn: unknown): Peer[] {
  return entriesOf(['ipsec', 'site-to-site', 'peer'].reduce(child, vpn)).map(([name, node]) => {
    const authentication = child(node, 'authentication')
    const rsa = child(authentication, 'rsa')
    return {
      ...readFields<PeerFields>(node, blankPeer(), PEER_PATHS),
      name,
      x509: parseX509(child(authentication, 'x509')),
      rsa: { ...readFields(rsa, blankRsa(), RSA_PATHS), isSet: { passphrase: child(rsa, 'passphrase') !== undefined } },
      tunnels: entriesOf(child(node, 'tunnel')).map(([number, tunnel]) => ({
        ...readFields<TunnelFields>(tunnel, blankTunnel(number), TUNNEL_PATHS),
        number,
      })),
      isSet: { dhcpInterface: child(node, 'dhcp-interface') !== undefined },
    }
  })
}

export function peerToOps(before: Peer | undefined, after: Peer): ConfigOp[] {
  const old = before ?? blankPeer()
  const name = after.name.trim()

  /** The keys go with their mode, or a passphrase would stay behind unseen. */
  function modeOps(mode: 'x509' | 'rsa', change: (path: string[]) => ConfigOp[]): ConfigOp[] {
    const path = peerPath(name, 'authentication', mode)
    if (after.authMode === mode) return change(path)
    return old.authMode === mode ? [{ op: 'delete', path }] : []
  }

  return [
    ...entryOps<Omit<Peer, 'x509' | 'rsa' | 'tunnels'>, 'name'>({
      path: ipsecPath('site-to-site', 'peer'),
      id: 'name',
      before: before ? [before] : [],
      after: [after],
      blank: blankPeer(),
      fields: PEER_PATHS,
      // VyOS treats an empty one as if it was in use.
      nodes: [['authentication', 'ppk'], ['vti']],
    }),
    ...modeOps('x509', (path) => x509ToOps(path, old.x509, after.x509)),
    ...modeOps('rsa', (path) => fieldOps(path, old.rsa, after.rsa, RSA_PATHS)),
    ...entryOps({
      path: peerPath(name, 'tunnel'),
      id: 'number',
      before: old.tunnels,
      after: after.tunnels,
      blank: blankTunnel(''),
      fields: TUNNEL_PATHS,
      nodes: [['local'], ['remote']],
    }),
  ]
}
