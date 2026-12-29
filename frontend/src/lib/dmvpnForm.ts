import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, entriesOf, isRecord } from './configTree'
import type { TunnelValues } from './tunnelForm'
import { ipsecPath } from './vpnIpsecForm'
import type { ConfigOp, DmvpnPeer } from './vyosApi'

// DMVPN is NHRP on a GRE tunnel without a remote address. An IPsec profile
// encrypts it.

// --- NHRP ------------------------------------------------------------------------

export const dmvpnPath = (...rest: string[]) => ['protocols', 'nhrp', ...rest]
export const dmvpnTunnelPath = (name: string, ...rest: string[]) => dmvpnPath('tunnel', name, ...rest)

interface Hub {
  /** In the tunnel, or "dynamic" to ask the hub for it. */
  address: string
  publicAddresses: string[]
}

interface Mapping {
  address: string
  /** Or "local", for an address of this router. */
  publicAddress: string
}

export type DmvpnRole = 'hub' | 'spoke'

export interface DmvpnTunnel {
  /** That of the tunnel interface. */
  name: string
  /** Not an option of VyOS: a spoke is one that has hubs. */
  role: DmvpnRole
  networkId: string
  password: Secret
  hubs: Hub[]
  multicast: string[]
  redirect: boolean
  shortcut: boolean
  noUnique: boolean
  holdTime: string
  mtu: string
  mappings: Mapping[]
  isSet: { password: boolean }
}

type TunnelFields = Omit<DmvpnTunnel, 'name' | 'role' | 'hubs' | 'mappings'>

const TUNNEL_PATHS: FieldPaths<TunnelFields> = {
  networkId: ['network-id'],
  password: ['authentication'],
  multicast: ['multicast'],
  redirect: ['redirect'],
  shortcut: ['shortcut'],
  noUnique: ['registration-no-unique'],
  holdTime: ['holdtime'],
  mtu: ['mtu'],
}

const HUBS = {
  id: 'address' as const,
  blank: { publicAddresses: [] as string[] },
  fields: { publicAddresses: ['nbma'] },
}
const MAPPINGS = { id: 'address' as const, blank: { publicAddress: '' }, fields: { publicAddress: ['nbma'] } }

const emptyTunnel: DmvpnTunnel = {
  name: '',
  role: 'hub',
  networkId: '',
  password: undefined,
  hubs: [],
  multicast: [],
  redirect: false,
  shortcut: false,
  noUnique: false,
  holdTime: '',
  mtu: '',
  mappings: [],
  isSet: { password: false },
}

/** What this role usually needs. Everything that only the other one has goes. */
export const roleValues = (role: DmvpnRole) =>
  role === 'hub'
    ? { role, hubs: [], multicast: ['dynamic'], redirect: true, shortcut: false, noUnique: false }
    : { role, hubs: [{ address: '', publicAddresses: [] }], multicast: [], redirect: false, shortcut: true }

export const newDmvpnTunnel = (): DmvpnTunnel => ({ ...emptyTunnel, ...roleValues('spoke'), networkId: '1' })

export function parseDmvpnTunnels(protocols: unknown): DmvpnTunnel[] {
  return entriesOf(child(child(protocols, 'nhrp'), 'tunnel')).map(([name, node]) => {
    const hubs = readEntries<Hub, 'address'>(child(child(node, 'nhs'), 'tunnel-ip'), HUBS)
    return {
      ...emptyTunnel,
      ...readFields<TunnelFields>(node, emptyTunnel, TUNNEL_PATHS),
      name,
      role: hubs.length > 0 ? 'spoke' : 'hub',
      hubs,
      mappings: readEntries<Mapping, 'address'>(child(child(node, 'map'), 'tunnel-ip'), MAPPINGS),
      isSet: { password: child(node, 'authentication') !== undefined },
    }
  })
}

export function dmvpnTunnelToOps(before: DmvpnTunnel | undefined, after: DmvpnTunnel): ConfigOp[] {
  const path = dmvpnTunnelPath(after.name.trim())
  const old = before ?? emptyTunnel
  return [
    ...fieldOps<TunnelFields>(path, old, after, TUNNEL_PATHS),
    ...entryOps<Hub, 'address'>({ ...HUBS, path: [...path, 'nhs', 'tunnel-ip'], before: old.hubs, after: after.hubs }),
    ...entryOps<Mapping, 'address'>({
      ...MAPPINGS,
      path: [...path, 'map', 'tunnel-ip'],
      before: old.mappings,
      after: after.mappings,
    }),
  ]
}

/** Whether NHRP is left without any tunnel, which VyOS can't handle. */
export function isEmptyDmvpn(protocols: unknown): boolean {
  const nhrp = child(protocols, 'nhrp')
  return isRecord(nhrp) && entriesOf(child(nhrp, 'tunnel')).length === 0
}

/** Why VyOS doesn't accept the interface for DMVPN, or why it can't work. */
export function tunnelInterfaceProblems(iface: TunnelValues | undefined): string[] {
  if (!iface) return ["It doesn't exist yet."]
  const problems: string[] = []
  if (iface.kind !== 'gre') problems.push('Its kind has to be GRE.')
  if (iface.remote) problems.push('It must not have a remote address.')
  if (iface.addresses.length === 0) problems.push('It needs an address, like 10.99.0.1/32.')
  if (iface.addresses.some((address) => !address.endsWith('/32'))) {
    problems.push('All its addresses have to end with /32, like 10.99.0.1/32.')
  }
  return problems
}

// --- IPsec profiles -----------------------------------------------------------------

export const profilePath = (name: string, ...rest: string[]) => ipsecPath('profile', name, ...rest)

export interface IpsecProfile {
  name: string
  disabled: boolean
  /** VyOS has only one, a pre-shared secret. */
  mode: string
  ikeGroup: string
  espGroup: string
  secret: Secret
  tunnels: string[]
  isSet: { secret: boolean }
}

type ProfileFields = Omit<IpsecProfile, 'name'>

const PROFILE_PATHS: FieldPaths<ProfileFields> = {
  disabled: ['disable'],
  mode: ['authentication', 'mode'],
  ikeGroup: ['ike-group'],
  espGroup: ['esp-group'],
  secret: ['authentication', 'pre-shared-secret'],
  tunnels: ['bind', 'tunnel'],
}

const emptyProfile: IpsecProfile = {
  name: '',
  disabled: false,
  mode: '',
  ikeGroup: '',
  espGroup: '',
  secret: undefined,
  tunnels: [],
  isSet: { secret: false },
}

export const newProfile = (tunnels: string[]): IpsecProfile => ({ ...emptyProfile, tunnels })

export function parseProfiles(vpn: unknown): IpsecProfile[] {
  return entriesOf(child(child(vpn, 'ipsec'), 'profile')).map(([name, node]) => ({
    ...readFields<ProfileFields>(node, emptyProfile, PROFILE_PATHS),
    name,
    isSet: { secret: child(child(node, 'authentication'), 'pre-shared-secret') !== undefined },
  }))
}

export function profileToOps(before: IpsecProfile | undefined, after: IpsecProfile): ConfigOp[] {
  const changed = !before || JSON.stringify(before) !== JSON.stringify(after)
  return entryOps<IpsecProfile, 'name'>({
    path: ipsecPath('profile'),
    id: 'name',
    before: before ? [before] : [],
    // Without the mode, VyOS leaves the secret out without a word.
    after: [changed ? { ...after, mode: 'pre-shared-secret' } : after],
    blank: emptyProfile,
    fields: PROFILE_PATHS,
  })
}

/** The profile that encrypts a tunnel. */
export const profileOf = (tunnel: string, profiles: IpsecProfile[]) =>
  profiles.find((profile) => !profile.disabled && profile.tunnels.includes(tunnel))

/** What happens without the profile of these tunnels. */
export const noEncryption = (tunnels: string[]) =>
  `Everything through ${tunnels.join(', ')} is then sent without encryption, or nothing arrives if the other routers still expect it.`

// --- live state ------------------------------------------------------------------------

/** Those of its hubs that a spoke is registered at. */
export function connectedHubs({ name, hubs }: DmvpnTunnel, peers: DmvpnPeer[]): Hub[] {
  const registered = peers.filter((peer) => peer.interface === name && peer.kind === 'nhs')
  return hubs.filter(({ address, publicAddresses }) =>
    registered.some((peer) => peer.address === address || publicAddresses.includes(peer.publicAddress ?? '')),
  )
}
