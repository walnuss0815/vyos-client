import { fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { asString, child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'
import { vppPath } from './vppForm'

/** The layer that an ACL looks at. */
export type AclType = 'ip' | 'mac'

export const aclPath = (type: AclType, ...rest: string[]) => vppPath('acl', type, ...rest)
export const aclRulePath = (type: AclType, { acl, number }: { acl: string; number: string }) =>
  aclPath(type, 'tag-name', acl, 'rule', number)

export interface Acl {
  name: string
  description: string
}

const aclsOf = (vpp: unknown, type: AclType) => childEntries(child(child(vpp, 'acl'), type), 'tag-name')

export const parseAcls = (vpp: unknown, type: AclType): Acl[] =>
  aclsOf(vpp, type).map(([name, node]) => ({ name, description: asString(child(node, 'description')) ?? '' }))

export function aclToOps(type: AclType, before: Acl | undefined, after: Acl): ConfigOp[] {
  const path = aclPath(type, 'tag-name', after.name.trim())
  const ops = fieldOps<Pick<Acl, 'description'>>(path, before ?? { description: '' }, after, {
    description: ['description'],
  })
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

// --- rules -----------------------------------------------------------------------

interface RuleOptions {
  description: string
  action: string
}

export interface IpRule extends RuleOptions {
  protocol: string
  sourcePrefix: string
  sourcePort: string
  destinationPrefix: string
  destinationPort: string
  tcpFlags: string[]
  tcpFlagsUnset: string[]
}

export interface MacRule extends RuleOptions {
  mac: string
  mask: string
  prefix: string
}

/** What tells a rule from all others. */
export interface RuleId {
  acl: string
  number: string
}

export const ACL_ACTIONS: Record<AclType, string[]> = {
  ip: ['permit', 'deny', 'permit-reflect'],
  mac: ['permit', 'deny'],
}

const IP_BLANK: IpRule = {
  description: '',
  action: '',
  protocol: '',
  sourcePrefix: '',
  sourcePort: '',
  destinationPrefix: '',
  destinationPort: '',
  tcpFlags: [],
  tcpFlagsUnset: [],
}

const IP_PATHS: FieldPaths<IpRule> = {
  description: ['description'],
  action: ['action'],
  protocol: ['protocol'],
  sourcePrefix: ['source', 'prefix'],
  sourcePort: ['source', 'port'],
  destinationPrefix: ['destination', 'prefix'],
  destinationPort: ['destination', 'port'],
  tcpFlags: ['tcp-flags', 'is-set'],
  tcpFlagsUnset: ['tcp-flags', 'is-not-set'],
}

const MAC_BLANK: MacRule = { description: '', action: '', mac: '', mask: '', prefix: '' }

const MAC_PATHS: FieldPaths<MacRule> = {
  description: ['description'],
  action: ['action'],
  mac: ['mac-address'],
  mask: ['mac-mask'],
  prefix: ['prefix'],
}

/** How to read the rules of one type and what to queue for them. */
export interface AclRuleFormat<R extends RuleOptions> {
  blank: R
  parse: (vpp: unknown) => (R & RuleId)[]
  toOps: (id: RuleId, before: R | undefined, after: R) => ConfigOp[]
}

const ruleFormat = <R extends RuleOptions>(type: AclType, blank: R, paths: FieldPaths<R>): AclRuleFormat<R> => ({
  blank,
  parse: (vpp) =>
    aclsOf(vpp, type).flatMap(([acl, node]) =>
      childEntries(node, 'rule').map(([number, rule]) => ({ ...readFields(rule, blank, paths), acl, number })),
    ),
  toOps: (id, before, after) =>
    // VyOS only accepts flags with the protocol tcp, even without any flag.
    fieldOps<R>(aclRulePath(type, id), before ?? blank, after, paths, type === 'ip' ? [['tcp-flags']] : []),
})

export const ipRuleFormat = ruleFormat('ip', IP_BLANK, IP_PATHS)
export const macRuleFormat = ruleFormat('mac', MAC_BLANK, MAC_PATHS)

/** For VPP, a rule without addresses only matches IPv4. */
export function ipv6PairError({ sourcePrefix, destinationPrefix }: IpRule): string | undefined {
  const [source, destination] = [sourcePrefix.trim(), destinationPrefix.trim()]
  if (source && destination && source.includes(':') !== destination.includes(':')) {
    return 'Source and destination have to be both IPv4 or both IPv6.'
  }
  if (!destination && source.includes(':')) return 'Enter ::/0 for every IPv6 destination.'
  if (!source && destination.includes(':')) return 'Also enter a source, such as ::/0 for every one.'
}

// --- interfaces --------------------------------------------------------------------

export interface IpAclInterface {
  name: string
  /** The names of the ACLs, in the order in which VPP checks them. */
  input: string[]
  output: string[]
}

const DIRECTIONS = ['input', 'output'] as const

export const parseIpAclInterfaces = (vpp: unknown): IpAclInterface[] =>
  childEntries(aclPath('ip').slice(1).reduce(child, vpp), 'interface').map(([name, node]) => {
    const namesOf = (direction: string) =>
      childEntries(child(node, direction), 'acl-tag').flatMap(([, tag]) => asString(child(tag, 'tag-name')) ?? [])
    return { name, input: namesOf('input'), output: namesOf('output') }
  })

/** The numbers only say in which order the ACLs are checked, so a changed list
 * gets new ones. VyOS rejects a direction without any. */
export function ipAclInterfaceToOps(before: IpAclInterface | undefined, after: IpAclInterface): ConfigOp[] {
  const path = aclPath('ip', 'interface', after.name.trim())
  return DIRECTIONS.flatMap((direction): ConfigOp[] => {
    const old = before?.[direction] ?? []
    if (JSON.stringify(old) === JSON.stringify(after[direction])) return []
    return [
      ...(old.length > 0 ? [{ op: 'delete', path: [...path, direction] } satisfies ConfigOp] : []),
      ...after[direction].map(
        (acl, i): ConfigOp => ({
          op: 'set',
          path: [...path, direction, 'acl-tag', String((i + 1) * 10), 'tag-name'],
          value: acl,
        }),
      ),
    ]
  })
}

export interface MacAclInterface {
  name: string
  acl: string
}

const MAC_INTERFACES = { id: 'name' as const, blank: { acl: '' }, fields: { acl: ['tag-name'] } }

export const parseMacAclInterfaces = (vpp: unknown): MacAclInterface[] =>
  readEntries<MacAclInterface, 'name'>(child(aclPath('mac').slice(1).reduce(child, vpp), 'interface'), MAC_INTERFACES)

export const macAclInterfaceToOps = (before: MacAclInterface | undefined, after: MacAclInterface): ConfigOp[] =>
  fieldOps(aclPath('mac', 'interface', after.name.trim()), before ?? MAC_INTERFACES.blank, after, MAC_INTERFACES.fields)
