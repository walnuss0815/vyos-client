import { fieldOps, readFields, type FieldPaths } from './configOps'
import { asString, child, childEntries } from './configTree'
import {
  blankIsisAuthentication,
  blankIsisCommonSettings,
  ISIS_COMMON_PATHS,
  isisAuthenticationOps,
  parseIsisAuthentication,
  parseIsisInterfaces,
  type IsisAuthentication,
  type IsisCommonSettings,
  type IsisInterface,
} from './isisForm'
import type { ConfigOp } from './vyosApi'

export const openfabricPath = (...rest: string[]) => ['protocols', 'openfabric', ...rest]

export const parseOpenfabric = (protocols: unknown) => {
  const node = child(protocols, 'openfabric')
  return { enabled: node !== undefined, net: asString(child(node, 'net')) ?? '' }
}

interface PlainDomain extends IsisCommonSettings {
  tier: string
}

export interface OpenfabricDomain extends PlainDomain {
  name: string
  password: IsisAuthentication
}

const DOMAIN_PATHS: FieldPaths<PlainDomain> = { ...ISIS_COMMON_PATHS, tier: ['fabric-tier'] }

export const blankOpenfabricDomain = (): OpenfabricDomain => ({
  ...blankIsisCommonSettings(),
  name: '',
  tier: '',
  password: blankIsisAuthentication(),
})

export const parseOpenfabricDomains = (protocols: unknown): OpenfabricDomain[] =>
  childEntries(child(protocols, 'openfabric'), 'domain').map(([name, node]) => ({
    ...readFields<PlainDomain>(node, blankOpenfabricDomain(), DOMAIN_PATHS),
    password: parseIsisAuthentication(child(node, 'domain-password')),
    name,
  }))

export function openfabricDomainToOps(before: OpenfabricDomain | undefined, after: OpenfabricDomain): ConfigOp[] {
  const path = openfabricPath('domain', after.name.trim())
  const old = before ?? blankOpenfabricDomain()
  const ops = [
    ...fieldOps<PlainDomain>(path, old, after, DOMAIN_PATHS),
    ...isisAuthenticationOps([...path, 'domain-password'], old.password, after.password),
  ]
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

export const domainNameError = (name: string) => (/\s/.test(name.trim()) ? 'Leave out the spaces.' : undefined)

export interface OpenfabricInterface extends IsisInterface {
  domain: string
}

export const openfabricInterfacePath = (domain: string, name: string) =>
  openfabricPath('domain', domain, 'interface', name)

/** The interfaces of all domains. */
export const parseOpenfabricInterfaces = (protocols: unknown): OpenfabricInterface[] =>
  childEntries(child(protocols, 'openfabric'), 'domain').flatMap(([domain, node]) =>
    parseIsisInterfaces(node).map((iface) => ({ ...iface, domain })),
  )
