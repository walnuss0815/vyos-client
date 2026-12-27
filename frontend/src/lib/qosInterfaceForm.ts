import { fieldOps, readFields, type FieldPaths } from './configOps'
import { childEntries } from './configTree'
import { parseQosMatchGroups } from './qosMatchForm'
import { parseQosPolicies, qosPolicyGaps } from './qosPolicyForm'
import type { ConfigOp } from './vyosApi'

export const qosInterfacePath = (name: string) => ['qos', 'interface', name]

/** The policies of an interface. */
export interface QosInterface {
  name: string
  ingress: string
  egress: string
}

export const BLANK_QOS_INTERFACE: QosInterface = { name: '', ingress: '', egress: '' }

const PATHS: FieldPaths<Omit<QosInterface, 'name'>> = { ingress: ['ingress'], egress: ['egress'] }

export const parseQosInterfaces = (qos: unknown): QosInterface[] =>
  childEntries(qos, 'interface').map(([name, node]) => ({ ...readFields(node, BLANK_QOS_INTERFACE, PATHS), name }))

export const qosInterfaceToOps = (before: QosInterface | undefined, after: QosInterface): ConfigOp[] =>
  fieldOps(qosInterfacePath(after.name.trim()), before ?? BLANK_QOS_INTERFACE, after, PATHS)

/** What uses a policy, such as "eth0". */
export const qosPolicyUsers = (qos: unknown, policy: string): string[] =>
  parseQosInterfaces(qos)
    .filter(({ ingress, egress }) => ingress === policy || egress === policy)
    .map(({ name }) => name)

/** What uses a match group, such as "policy WAN-OUT class 10". */
export const qosMatchGroupUsers = (qos: unknown, group: string): string[] => [
  ...parseQosPolicies(qos).flatMap(({ name, classes }) =>
    classes
      .filter(({ matchGroups }) => matchGroups.includes(group))
      .map(({ number }) => `policy ${name} class ${number}`),
  ),
  ...parseQosMatchGroups(qos)
    .filter(({ groups }) => groups.includes(group))
    .map(({ name }) => `match group ${name}`),
]

/** What keeps VyOS from accepting the configuration. */
export function qosProblems(qos: unknown): string[] {
  const policies = parseQosPolicies(qos)
  const groups = parseQosMatchGroups(qos)
  const interfaces = parseQosInterfaces(qos)
  const problems: string[] = []

  for (const name of new Set(policies.flatMap(({ classes }) => classes.flatMap((cls) => cls.matchGroups)))) {
    const users = qosMatchGroupUsers(qos, name).join(', ')
    const group = groups.find((other) => other.name === name)
    // With other groups left, VyOS only ignores the missing one.
    if (groups.length === 0) problems.push(`There is no match group ${name}, but it is used by ${users}.`)
    else if (group?.matches.length === 0 && group.groups.length === 0) {
      problems.push(`Match group ${name} is empty, but it is used by ${users}.`)
    }
  }

  // VyOS doesn't check the policies before one of them is used.
  if (interfaces.length === 0) return problems

  const names = policies.map(({ name }) => name)
  for (const { name, ingress, egress } of interfaces) {
    for (const policy of [ingress, egress]) {
      if (policy && !names.includes(policy)) problems.push(`There is no policy ${policy}, but ${name} uses it.`)
    }
  }
  for (const name of new Set(names.filter((name, i) => names.indexOf(name) !== i))) {
    problems.push(`Several policies have the name ${name}.`)
  }
  for (const policy of policies) {
    problems.push(...qosPolicyGaps(policy).map((gap) => `Policy ${policy.name} needs ${gap}.`))
  }
  return problems
}
