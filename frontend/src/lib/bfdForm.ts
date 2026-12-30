import { entryOps, readFields, type FieldPaths } from './configOps'
import { asString, child, childEntries, isRecord } from './configTree'
import { ipAddressError } from './fieldChecks'
import { missingError } from './formFields'
import { titleOf } from './interfaceUses'
import type { ConfigOp } from './vyosApi'

/** What a profile and a peer have in common. */
export interface BfdOptions {
  receive: string
  transmit: string
  multiplier: string
  echoMode: boolean
  echoInterval: string
  minimumTtl: string
  passive: boolean
  shutdown: boolean
}

export interface BfdProfile extends BfdOptions {
  name: string
}

export interface BfdPeer extends BfdOptions {
  /** Its address. */
  name: string
  profile: string
  sourceAddress: string
  sourceInterface: string
  vrf: string
  multihop: boolean
}

const OPTION_FIELDS: FieldPaths<BfdOptions> = {
  receive: ['interval', 'receive'],
  transmit: ['interval', 'transmit'],
  multiplier: ['interval', 'multiplier'],
  echoMode: ['echo-mode'],
  echoInterval: ['interval', 'echo-interval'],
  minimumTtl: ['minimum-ttl'],
  passive: ['passive'],
  shutdown: ['shutdown'],
}
const PEER_FIELDS: FieldPaths<Omit<BfdPeer, 'name'>> = {
  ...OPTION_FIELDS,
  profile: ['profile'],
  sourceAddress: ['source', 'address'],
  sourceInterface: ['source', 'interface'],
  vrf: ['vrf'],
  multihop: ['multihop'],
}

const BLANK_OPTIONS: BfdOptions = {
  receive: '',
  transmit: '',
  multiplier: '',
  echoMode: false,
  echoInterval: '',
  minimumTtl: '',
  passive: false,
  shutdown: false,
}
export const BLANK_BFD_PROFILE: BfdProfile = { ...BLANK_OPTIONS, name: '' }
export const BLANK_BFD_PEER: BfdPeer = {
  ...BLANK_OPTIONS,
  name: '',
  profile: '',
  sourceAddress: '',
  sourceInterface: '',
  vrf: '',
  multihop: false,
}

export const BFD_DEFAULTS = { receive: '300', transmit: '300', multiplier: '3' }

export const bfdPath = (...rest: string[]) => ['protocols', 'bfd', ...rest]

const parse = <V extends { name: string }>(protocols: unknown, kind: string, blank: V, fields: FieldPaths<Omit<V, 'name'>>) =>
  childEntries(child(protocols, 'bfd'), kind).map(([name, node]) => ({
    ...readFields<Omit<V, 'name'>>(node, blank, fields),
    name,
  }))

export const parseBfdProfiles = (protocols: unknown): BfdProfile[] =>
  parse(protocols, 'profile', BLANK_BFD_PROFILE, OPTION_FIELDS)
export const parseBfdPeers = (protocols: unknown): BfdPeer[] => parse(protocols, 'peer', BLANK_BFD_PEER, PEER_FIELDS)

export const bfdProfileToOps = (before: BfdProfile | undefined, after: BfdProfile): ConfigOp[] =>
  entryOps<BfdProfile, 'name'>({
    path: bfdPath('profile'),
    id: 'name',
    before: before ? [before] : [],
    after: [after],
    blank: BLANK_OPTIONS,
    fields: OPTION_FIELDS,
    nodes: [['interval']],
  })

export const bfdPeerToOps = (before: BfdPeer | undefined, after: BfdPeer): ConfigOp[] =>
  entryOps<BfdPeer, 'name'>({
    path: bfdPath('peer'),
    id: 'name',
    before: before ? [before] : [],
    // VyOS rejects these together.
    after: [
      after.multihop ? { ...after, sourceInterface: '', echoMode: false, echoInterval: '' } : { ...after, minimumTtl: '' },
    ],
    blank: BLANK_BFD_PEER,
    fields: PEER_FIELDS,
    nodes: [['interval'], ['source']],
  })

const isLinkLocal = (address: string) => /^fe[89ab][0-9a-f]:/i.test(address.trim())

/** What VyOS rejects about a peer. A missing value only counts once the form
 * is `submitted`. */
export function bfdPeerErrors(
  peer: BfdPeer,
  { profiles, vrfs, submitted }: { profiles: string[]; vrfs?: string[]; submitted: boolean },
) {
  const ipv6 = peer.name.includes(':')
  const needsAddress = ipv6 || peer.multihop
  return {
    needsAddress,
    needsInterface: isLinkLocal(peer.name) && !peer.multihop,
    sourceAddress:
      submitted && needsAddress && !peer.sourceAddress.trim()
        ? 'Enter an address of this router.'
        : ipAddressError(peer.sourceAddress, ipv6 ? 'IPv6' : 'IPv4'),
    sourceInterface:
      submitted && isLinkLocal(peer.name) && !peer.multihop && !peer.sourceInterface.trim()
        ? 'Enter the interface: addresses with fe80 exist on each.'
        : undefined,
    multihop:
      isLinkLocal(peer.name) && peer.multihop
        ? 'Not possible with an address that starts with fe80: it is only valid in one network.'
        : undefined,
    profile: missingError(peer.profile.trim(), profiles, 'profile'),
    vrf: missingError(peer.vrf.trim(), vrfs, 'VRF'),
  }
}

/** After how many milliseconds of silence a neighbor with the same timers
 * counts as gone. The profile fills in what isn't set, and also replaces
 * defaults: the routing service can't tell them from what isn't set. */
export function bfdDetectionTime(options: BfdOptions, profile?: BfdOptions): number | undefined {
  const value = (key: keyof typeof BFD_DEFAULTS) => {
    const own = options[key].trim() || BFD_DEFAULTS[key]
    return Number(Number(own) === Number(BFD_DEFAULTS[key]) ? profile?.[key] || own : own)
  }
  const time = Math.max(value('receive'), value('transmit')) * value('multiplier')
  return Number.isInteger(time) && time > 0 ? time : undefined
}

/** Everything in the configuration that uses a BFD profile, such as
 * "Protocols: Static route 192.0.2.0/24". */
export function bfdProfileUses(config: unknown, name: string): string[] {
  const uses: string[] = []

  function walk(node: unknown, path: string[]) {
    if (!isRecord(node)) return
    const isUser = path.at(-1) === 'bfd' || (path.at(-2) === 'peer' && path.at(-3) === 'bfd')
    if (isUser && asString(isRecord(node.profile) ? undefined : node.profile) === name) uses.push(titleOf(path))
    for (const [key, value] of Object.entries(node)) walk(value, [...path, key])
  }

  for (const area of ['protocols', 'vrf']) walk(child(config, area), [area])
  return uses
}
