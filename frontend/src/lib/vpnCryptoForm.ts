import { entryOps, readFields, type FieldPaths, type Secret } from './configOps'
import { asString, child, entriesOf } from './configTree'
import { ipsecPath } from './vpnIpsecForm'
import type { ConfigOp } from './vyosApi'

export type CryptoGroupKind = 'ike-group' | 'esp-group'

export const cryptoGroupPath = (kind: CryptoGroupKind, name: string) => ipsecPath(kind, name)

// --- proposals ----------------------------------------------------------------

export interface Proposal {
  number: string
  encryption: string
  hash: string
  esn: string
  /** Only IKE. */
  dhGroup: string
  prf: string
}

type ProposalFields = Omit<Proposal, 'number'>

/** VyOS's own defaults are weak: aes128, sha1 and DH group 2. */
export const newProposal = (kind: CryptoGroupKind, number: string): Proposal => ({
  number,
  encryption: 'aes256',
  hash: 'sha256',
  esn: '',
  dhGroup: kind === 'ike-group' ? '14' : '',
  prf: '',
})

const blankProposal: ProposalFields = { encryption: '', hash: '', esn: '', dhGroup: '', prf: '' }

const PROPOSAL_PATHS: FieldPaths<ProposalFields> = {
  encryption: ['encryption'],
  hash: ['hash'],
  esn: ['esn'],
  dhGroup: ['dh-group'],
  prf: ['prf'],
}

/** Such as "10: aes256 / sha256 / dh14", with VyOS's defaults for what isn't
 * set. */
export function describeProposal(kind: CryptoGroupKind, proposal: Proposal): string {
  const { number, encryption, hash, dhGroup, prf, esn } = proposal
  const parts = [encryption || 'aes128', hash || 'sha1']
  if (kind === 'ike-group') parts.push(`dh${dhGroup || '2'}`)
  if (prf) parts.push(prf)
  if (esn && esn !== 'disabled') parts.push(`esn ${esn}`)
  return `${number}: ${parts.join(' / ')}`
}

const parseProposals = (group: unknown): Proposal[] =>
  entriesOf(child(group, 'proposal')).map(([number, node]) => ({
    ...readFields(node, blankProposal, PROPOSAL_PATHS),
    number,
  }))

const proposalOps = (path: string[], before: Proposal[], after: Proposal[]) =>
  entryOps({
    path: [...path, 'proposal'],
    id: 'number',
    before,
    after,
    blank: blankProposal,
    fields: PROPOSAL_PATHS,
  })

// --- IKE groups ---------------------------------------------------------------

export interface IkeGroup {
  name: string
  keyExchange: string
  /** Only for IKEv1. */
  mode: string
  lifetime: string
  closeAction: string
  reauth: boolean
  noMobike: boolean
  /** Its node alone already switches it on, with VyOS's defaults. */
  dpd: boolean
  dpdAction: string
  dpdInterval: string
  dpdTimeout: string
  proposals: Proposal[]
}

type IkeFields = Omit<IkeGroup, 'name' | 'proposals'>

const blankIkeGroup: IkeGroup = {
  name: '',
  keyExchange: '',
  mode: '',
  lifetime: '',
  closeAction: '',
  reauth: false,
  noMobike: false,
  dpd: false,
  dpdAction: '',
  dpdInterval: '',
  dpdTimeout: '',
  proposals: [],
}

export const newIkeGroup = (): IkeGroup => ({
  ...blankIkeGroup,
  keyExchange: 'ikev2',
  proposals: [newProposal('ike-group', '10')],
})

const IKE_PATHS: FieldPaths<IkeFields> = {
  keyExchange: ['key-exchange'],
  mode: ['mode'],
  lifetime: ['lifetime'],
  closeAction: ['close-action'],
  reauth: ['ikev2-reauth'],
  noMobike: ['disable-mobike'],
  dpd: ['dead-peer-detection'],
  dpdAction: ['dead-peer-detection', 'action'],
  dpdInterval: ['dead-peer-detection', 'interval'],
  dpdTimeout: ['dead-peer-detection', 'timeout'],
}

export function parseIkeGroups(vpn: unknown): IkeGroup[] {
  return entriesOf(child(child(vpn, 'ipsec'), 'ike-group')).map(([name, node]) => ({
    ...readFields<IkeFields>(node, blankIkeGroup, IKE_PATHS),
    name,
    proposals: parseProposals(node),
  }))
}

export function ikeGroupToOps(before: IkeGroup | undefined, after: IkeGroup): ConfigOp[] {
  const values = after.dpd ? after : { ...after, dpdAction: '', dpdInterval: '', dpdTimeout: '' }
  return [
    ...entryOps<Omit<IkeGroup, 'proposals'>, 'name'>({
      path: ipsecPath('ike-group'),
      id: 'name',
      before: before ? [before] : [],
      after: [values],
      blank: blankIkeGroup,
      fields: IKE_PATHS,
      nodes: [['dead-peer-detection']],
    }),
    ...proposalOps(cryptoGroupPath('ike-group', after.name.trim()), before?.proposals ?? [], after.proposals),
  ]
}

// --- ESP groups ---------------------------------------------------------------

export interface EspGroup {
  name: string
  mode: string
  pfs: string
  lifetime: string
  lifeBytes: string
  lifePackets: string
  compression: boolean
  noRekey: boolean
  proposals: Proposal[]
}

type EspFields = Omit<EspGroup, 'name' | 'proposals'>

const blankEspGroup: EspGroup = {
  name: '',
  mode: '',
  pfs: '',
  lifetime: '',
  lifeBytes: '',
  lifePackets: '',
  compression: false,
  noRekey: false,
  proposals: [],
}

export const newEspGroup = (): EspGroup => ({ ...blankEspGroup, proposals: [newProposal('esp-group', '10')] })

const ESP_PATHS: FieldPaths<EspFields> = {
  mode: ['mode'],
  pfs: ['pfs'],
  lifetime: ['lifetime'],
  lifeBytes: ['life-bytes'],
  lifePackets: ['life-packets'],
  compression: ['compression'],
  noRekey: ['disable-rekey'],
}

export function parseEspGroups(vpn: unknown): EspGroup[] {
  return entriesOf(child(child(vpn, 'ipsec'), 'esp-group')).map(([name, node]) => ({
    ...readFields<EspFields>(node, blankEspGroup, ESP_PATHS),
    name,
    proposals: parseProposals(node),
  }))
}

export function espGroupToOps(before: EspGroup | undefined, after: EspGroup): ConfigOp[] {
  return [
    ...entryOps<Omit<EspGroup, 'proposals'>, 'name'>({
      path: ipsecPath('esp-group'),
      id: 'name',
      before: before ? [before] : [],
      after: [after],
      blank: blankEspGroup,
      fields: ESP_PATHS,
    }),
    ...proposalOps(cryptoGroupPath('esp-group', after.name.trim()), before?.proposals ?? [], after.proposals),
  ]
}

// --- who uses the groups ------------------------------------------------------

export interface CryptoGroupUse {
  kind: CryptoGroupKind
  group: string
  /** Such as "peer branch". */
  user: string
}

/** Everything that names an IKE or ESP group. VyOS rejects a commit that
 * leaves one of them without its group. */
export function parseCryptoGroupUses(vpn: unknown): CryptoGroupUse[] {
  const ipsec = child(vpn, 'ipsec')
  const uses: CryptoGroupUse[] = []

  function add(kind: CryptoGroupKind, group: unknown, user: string) {
    const name = asString(group)
    const isListed = uses.some((use) => use.kind === kind && use.group === name && use.user === user)
    if (name && !isListed) uses.push({ kind, group: name, user })
  }
  function addBoth(node: unknown, user: string) {
    add('ike-group', child(node, 'ike-group'), user)
    add('esp-group', child(node, 'esp-group'), user)
  }

  for (const [name, node] of entriesOf(child(child(ipsec, 'site-to-site'), 'peer'))) {
    const user = `peer ${name}`
    addBoth(node, user)
    add('esp-group', child(node, 'default-esp-group'), user)
    add('esp-group', child(child(node, 'vti'), 'esp-group'), user)
    for (const [, tunnel] of entriesOf(child(node, 'tunnel'))) add('esp-group', child(tunnel, 'esp-group'), user)
  }
  for (const [name, node] of entriesOf(child(child(ipsec, 'remote-access'), 'connection'))) {
    addBoth(node, `connection ${name}`)
  }
  for (const [name, node] of entriesOf(child(ipsec, 'profile'))) addBoth(node, `DMVPN profile ${name}`)
  addBoth(['l2tp', 'remote-access', 'ipsec-settings'].reduce(child, vpn), 'L2TP')
  return uses
}

// --- pre-shared keys ------------------------------------------------------------

/** Post-quantum keys look the same, but are a list of their own. */
export type SharedKeyKind = 'psk' | 'ppk'

export interface SharedKey {
  name: string
  ids: string[]
  secret: Secret
  secretType: string
  /** Only pre-shared keys: whose address is another ID. */
  dhcpInterfaces: string[]
  isSet: { secret: boolean }
}

type SharedKeyFields = Omit<SharedKey, 'name'>

export const blankSharedKey = (): SharedKey => ({
  name: '',
  ids: [],
  secret: undefined,
  secretType: '',
  dhcpInterfaces: [],
  isSet: { secret: false },
})

const SHARED_KEY_PATHS: FieldPaths<SharedKeyFields> = {
  ids: ['id'],
  secret: ['secret'],
  secretType: ['secret-type'],
  dhcpInterfaces: ['dhcp-interface'],
}

export const sharedKeyPath = (kind: SharedKeyKind, name: string) => ipsecPath('authentication', kind, name)

export function parseSharedKeys(vpn: unknown, kind: SharedKeyKind): SharedKey[] {
  return entriesOf(['ipsec', 'authentication', kind].reduce(child, vpn)).map(([name, node]) => ({
    ...readFields<SharedKeyFields>(node, blankSharedKey(), SHARED_KEY_PATHS),
    name,
    isSet: { secret: child(node, 'secret') !== undefined },
  }))
}

export function sharedKeyToOps(kind: SharedKeyKind, before: SharedKey | undefined, after: SharedKey): ConfigOp[] {
  return entryOps({
    path: ipsecPath('authentication', kind),
    id: 'name',
    before: before ? [before] : [],
    after: [after],
    blank: blankSharedKey(),
    fields: SHARED_KEY_PATHS,
  })
}

// --- what VyOS accepts ----------------------------------------------------------

export const ENCRYPTION_CIPHERS = [
  'null',
  'aes128',
  'aes192',
  'aes256',
  'aes128ctr',
  'aes192ctr',
  'aes256ctr',
  'aes128ccm64',
  'aes192ccm64',
  'aes256ccm64',
  'aes128ccm96',
  'aes192ccm96',
  'aes256ccm96',
  'aes128ccm128',
  'aes192ccm128',
  'aes256ccm128',
  'aes128gcm64',
  'aes192gcm64',
  'aes256gcm64',
  'aes128gcm96',
  'aes192gcm96',
  'aes256gcm96',
  'aes128gcm128',
  'aes192gcm128',
  'aes256gcm128',
  'aes128gmac',
  'aes192gmac',
  'aes256gmac',
  '3des',
  'blowfish128',
  'blowfish192',
  'blowfish256',
  'camellia128',
  'camellia192',
  'camellia256',
  'camellia128ctr',
  'camellia192ctr',
  'camellia256ctr',
  'camellia128ccm64',
  'camellia192ccm64',
  'camellia256ccm64',
  'camellia128ccm96',
  'camellia192ccm96',
  'camellia256ccm96',
  'camellia128ccm128',
  'camellia192ccm128',
  'camellia256ccm128',
  'serpent128',
  'serpent192',
  'serpent256',
  'twofish128',
  'twofish192',
  'twofish256',
  'cast128',
  'chacha20poly1305',
]

export const HASH_ALGORITHMS = [
  'md5',
  'md5_128',
  'sha1',
  'sha1_160',
  'sha256',
  'sha256_96',
  'sha384',
  'sha512',
  'aesxcbc',
  'aescmac',
  'aes128gmac',
  'aes192gmac',
  'aes256gmac',
]

/** VyOS can't derive the PRF of an IKE proposal from these. */
export const HASHES_WITHOUT_PRF = ['aes128gmac', 'aes192gmac', 'aes256gmac', 'sha256_96']

export const PRF_ALGORITHMS = ['prfmd5', 'prfsha1', 'prfaesxcbc', 'prfaescmac', 'prfsha256', 'prfsha384', 'prfsha512']

export const DH_GROUPS = ['1', '2', '5', ...Array.from({ length: 22 }, (_, i) => String(i + 14))]
