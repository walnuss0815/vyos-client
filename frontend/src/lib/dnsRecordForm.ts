import { entryOps, fieldOps, multiValueDiffOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { asArray, child, childEntries, isFlagPresent } from './configTree'
import { isMaskedPath } from './masking'
import { dnsForwardingPath } from './serviceDnsForwardingForm'
import type { ConfigOp } from './vyosApi'

export const DNS_RECORD_TYPES = ['a', 'aaaa', 'cname', 'mx', 'txt', 'srv', 'ns', 'ptr', 'spf', 'naptr'] as const

export type DnsRecordType = (typeof DNS_RECORD_TYPES)[number]

/** Where the types without entries of their own have their value. */
const LEAVES: Partial<Record<DnsRecordType, string>> = {
  a: 'address',
  aaaa: 'address',
  cname: 'target',
  ns: 'target',
  ptr: 'target',
  txt: 'value',
  spf: 'value',
}

const SINGLE_VALUE: readonly DnsRecordType[] = ['cname', 'ptr', 'spf']

export interface MailServer {
  host: string
  priority: string
}

export interface ServiceHost {
  /** Only tells the entries apart. */
  id: string
  host: string
  port: string
  priority: string
  weight: string
}

export interface NaptrRule {
  number: string
  service: string
  replacement: string
  regexp: string
  order: string
  preference: string
  lookupSrv: boolean
  lookupA: boolean
  resolveUri: boolean
  protocolSpecific: boolean
}

export interface DnsRecordValues {
  /** For the types that can have several. */
  values: string[]
  /** For the others. */
  value: string
  /** Replaces a text that is masked because of the name of its record. */
  newText: Secret
  mailServers: MailServer[]
  hosts: ServiceHost[]
  rules: NaptrRule[]
  ttl: string
  disabled: boolean
}

export interface DnsRecord extends DnsRecordValues {
  domain: string
  type: DnsRecordType
  /** As in the configuration: "@" for the domain itself. */
  name: string
}

export interface OwnDomain {
  name: string
  disabled: boolean
  /** Whether the router answers for it, even if that is with "doesn't exist". */
  answers: boolean
}

export const BLANK_DNS_RECORD: DnsRecordValues = {
  values: [],
  value: '',
  newText: undefined,
  mailServers: [],
  hosts: [],
  rules: [],
  ttl: '',
  disabled: false,
}

const OPTIONS: FieldPaths<Pick<DnsRecordValues, 'ttl' | 'disabled'>> = { ttl: ['ttl'], disabled: ['disable'] }

const MAIL_SERVER = { id: 'host' as const, blank: { priority: '' }, fields: { priority: ['priority'] } }

const SERVICE_HOST = {
  id: 'id' as const,
  blank: { host: '', port: '', priority: '', weight: '' },
  fields: { host: ['hostname'], port: ['port'], priority: ['priority'], weight: ['weight'] },
}

const NAPTR_RULE = {
  id: 'number' as const,
  blank: {
    service: '',
    replacement: '',
    regexp: '',
    order: '',
    preference: '',
    lookupSrv: false,
    lookupA: false,
    resolveUri: false,
    protocolSpecific: false,
  },
  fields: {
    service: ['service'],
    replacement: ['replacement'],
    regexp: ['regexp'],
    order: ['order'],
    preference: ['preference'],
    lookupSrv: ['lookup-srv'],
    lookupA: ['lookup-a'],
    resolveUri: ['resolve-uri'],
    protocolSpecific: ['protocol-specific'],
  },
}

export const ownDomainPath = (name: string) => [...dnsForwardingPath(), 'authoritative-domain', name]

export const dnsRecordPath = ({ domain, type, name }: Pick<DnsRecord, 'domain' | 'type' | 'name'>) => [
  ...ownDomainPath(domain),
  'records',
  type,
  name,
]

/** Whether the record has a text that the app doesn't show, such as the one of
 * default._domainkey: names with "key" look like secrets. */
export const hasMaskedText = (record: DnsRecord) =>
  record.values.length > 0 && LEAVES[record.type] === 'value' && isMaskedPath([...dnsRecordPath(record), 'value'])

/** VyOS only knows a wildcard for addresses. */
export const canBeWildcard = (type: DnsRecordType) => type === 'a' || type === 'aaaa'

/** The name that devices ask for. */
export function fullRecordName({ domain, type, name }: Pick<DnsRecord, 'domain' | 'type' | 'name'>): string {
  if (name === '@') return domain
  return `${name === 'any' && canBeWildcard(type) ? '*' : name}.${domain}`
}

/** Such as "A record nas.example.com". */
export const dnsRecordTitle = (record: Pick<DnsRecord, 'domain' | 'type' | 'name'>) =>
  `${record.type.toUpperCase()} record ${fullRecordName(record)}`

export function describeDnsRecord({ type, values, mailServers, hosts, rules }: DnsRecord): string {
  if (type === 'mx') return mailServers.map(({ host, priority }) => `${host} (${priority || 10})`).join(', ')
  if (type === 'srv') return hosts.map(({ host, port }) => `${host} port ${port}`).join(', ')
  if (type === 'naptr') return rules.map(({ service, replacement }) => `${service} ${replacement}`).join(', ')
  return values.join(', ')
}

export function parseOwnDomains(forwarding: unknown): OwnDomain[] {
  return childEntries(forwarding, 'authoritative-domain').map(([name, node]) => ({
    name,
    disabled: isFlagPresent(node, 'disable'),
    answers: isFlagPresent(node, 'records') && !isFlagPresent(node, 'disable'),
  }))
}

/** The records of all domains. */
export function parseDnsRecords(forwarding: unknown): DnsRecord[] {
  return childEntries(forwarding, 'authoritative-domain').flatMap(([domain, node]) =>
    DNS_RECORD_TYPES.flatMap((type) =>
      childEntries(child(node, 'records'), type).map(([name, record]) => {
        const leaf = LEAVES[type]
        const values = leaf ? asArray(child(record, leaf)) : []
        return {
          ...BLANK_DNS_RECORD,
          ...readFields(record, { ttl: '', disabled: false }, OPTIONS),
          domain,
          type,
          name,
          values,
          value: values[0] ?? '',
          mailServers: type === 'mx' ? readEntries<MailServer, 'host'>(child(record, 'server'), MAIL_SERVER) : [],
          hosts: type === 'srv' ? readEntries<ServiceHost, 'id'>(child(record, 'entry'), SERVICE_HOST) : [],
          rules: type === 'naptr' ? readEntries<NaptrRule, 'number'>(child(record, 'rule'), NAPTR_RULE) : [],
        }
      }),
    ),
  )
}

/** `before` is undefined for a new record. */
export function dnsRecordToOps(
  record: Pick<DnsRecord, 'domain' | 'type' | 'name'>,
  before: DnsRecordValues | undefined,
  after: DnsRecordValues,
): ConfigOp[] {
  const path = dnsRecordPath(record)
  const old = before ?? BLANK_DNS_RECORD
  return [...valueOps(path, record.type, old, after), ...fieldOps(path, options(old), options(after), OPTIONS)]
}

const options = ({ ttl, disabled }: DnsRecordValues) => ({ ttl, disabled })

function valueOps(path: string[], type: DnsRecordType, before: DnsRecordValues, after: DnsRecordValues): ConfigOp[] {
  if (type === 'mx') {
    return entryOps<MailServer, 'host'>({
      path: [...path, 'server'],
      before: before.mailServers,
      after: after.mailServers,
      ...MAIL_SERVER,
    })
  }
  if (type === 'srv') {
    return entryOps<ServiceHost, 'id'>({
      path: [...path, 'entry'],
      before: before.hosts,
      after: after.hosts,
      ...SERVICE_HOST,
    })
  }
  if (type === 'naptr') {
    return entryOps<NaptrRule, 'number'>({
      path: [...path, 'rule'],
      before: before.rules,
      after: after.rules,
      ...NAPTR_RULE,
    })
  }

  const leaf = [...path, LEAVES[type]!]
  const newText = after.newText?.trim()
  // There can be several masked texts, which can't be told apart.
  if (newText) {
    return [
      { op: 'delete', path: leaf },
      { op: 'set', path: leaf, value: newText },
    ]
  }
  if (SINGLE_VALUE.includes(type)) {
    return fieldOps(leaf, { value: before.value }, { value: after.value }, { value: [] })
  }
  return multiValueDiffOps(leaf, before.values, after.values)
}

/** The next free number for an entry of an SRV record. */
export const nextHostId = (hosts: ServiceHost[]) => String(Math.max(-1, ...hosts.map(({ id }) => Number(id))) + 1)

const NAME = /^[-\w]+(\.[-\w]+)*$/

/** A complete name, such as the target of a record. VyOS accepts empty parts,
 * as in "a..b", but the DNS server then doesn't start anymore. */
export function dnsNameError(input: string): string | undefined {
  const name = input.trim()
  if (name === '') return
  if (name.endsWith('.')) return 'Leave out the dot at the end.'
  if (!NAME.test(name)) return 'Use only letters, digits, - and _, with single dots between them.'
  if (name.length > 63) return 'Too long, VyOS allows at most 63 characters.'
}

/** The name of a record below its domain. */
export function recordNameError(input: string, type: DnsRecordType): string | undefined {
  const name = input.trim()
  if (name === '@') return 'Choose "The domain itself" instead.'
  if (name === '*' || (name === 'any' && canBeWildcard(type))) {
    return canBeWildcard(type) ? 'Choose "All other names" instead.' : 'Only A and AAAA records can be for all names.'
  }
  return dnsNameError(name)
}

export function ownDomainError(input: string): string | undefined {
  return input.trim().startsWith('-') ? "Can't start with -." : dnsNameError(input)
}

/** With a single backslash at the end, the DNS server doesn't start anymore. */
export function recordTextError(input: string): string | undefined {
  if (/["']/.test(input)) return "Can't contain quotes."
  if (/\\*$/.exec(input.trim())![0].length % 2 === 1) return 'Write \\\\ for a backslash at the end.'
}
