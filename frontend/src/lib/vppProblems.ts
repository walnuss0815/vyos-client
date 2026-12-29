import { child, childEntries, isRecord } from './configTree'
import { parseSflow } from './trafficExportForm'
import { ACL_ACTIONS, parseAcls, type AclType } from './vppAclForm'
import { parseVppSflow } from './vppExportForm'
import { parseVpp, parseVppExporter } from './vppForm'
import { hasPool, parseCgnat, parseCgnatRules, parseNat44, parseNat44Rules, type NatSides } from './vppNatForm'

interface Trees {
  vpp: unknown
  interfaces: unknown
  service: unknown
  system: unknown
}

const hasVppInterfaces = (interfaces: unknown) => {
  const node = child(interfaces, 'vpp')
  return isRecord(node) && Object.values(node).some((type) => isRecord(type) && Object.keys(type).length > 0)
}

/** What would stay behind without VPP, so that VyOS doesn't remove it. */
export function leftWithoutVpp({ vpp, interfaces, service }: Trees): { interfaces: boolean; exporter: boolean } {
  const isRemoved = !parseVpp(vpp).enabled
  return {
    interfaces: isRemoved && hasVppInterfaces(interfaces),
    exporter: isRemoved && parseVppExporter(service).enabled,
  }
}

/** Why VyOS would reject the configuration of VPP, where one part of it needs
 * another. */
export function vppProblems(trees: Trees): string[] {
  const { vpp, system } = trees
  const { enabled, cards } = parseVpp(vpp)
  if (!enabled) {
    const left = leftWithoutVpp(trees)
    return [
      left.interfaces && 'VPP is off, but it still has interfaces.',
      left.exporter && 'VPP is off, but the Prometheus exporter for it is still on.',
    ].filter((text) => text !== false)
  }

  const nat44 = parseNat44(vpp)
  const cgnat = parseCgnat(vpp)
  const hasSides = ({ inside, outside }: NatSides) => inside.length > 0 && outside.length > 0
  const sflow = parseSflow(system)

  return [
    cards.length === 0 && 'Add a network card for VPP on the page Overview.',
    nat44.enabled && !hasSides(nat44) && 'NAT44: choose the inside and the outside interfaces.',
    nat44.enabled &&
      !hasPool(nat44) &&
      parseNat44Rules(vpp).length === 0 &&
      'NAT44: enter where the outside addresses come from, or add a static rule.',
    cgnat.enabled && !hasSides(cgnat) && 'CGNAT: choose the inside and the outside interfaces.',
    cgnat.enabled && parseCgnatRules(vpp).length === 0 && 'CGNAT: add a rule.',
    ...(Object.keys(ACL_ACTIONS) as AclType[]).flatMap((type) =>
      parseAcls(vpp, type)
        .filter(({ name }) => {
          const acl = childEntries(child(child(vpp, 'acl'), type), 'tag-name').find(([other]) => other === name)?.[1]
          return childEntries(acl, 'rule').length === 0
        })
        .map(({ name }) => `Add a rule to the ${type === 'ip' ? 'IP' : 'MAC'} ACL ${name}.`),
    ),
    parseVppSflow(vpp).enabled &&
      sflow.servers.length === 0 &&
      'sFlow: add a collector under System › More › Traffic export.',
  ].filter((text) => text !== false)
}
