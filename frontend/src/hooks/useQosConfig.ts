import {
  parseQosInterfaces,
  qosInterfacePath,
  qosMatchGroupUsers,
  qosPolicyUsers,
  qosProblems,
} from '../lib/qosInterfaceForm'
import { parseQosMatchGroups, qosMatchGroupPath } from '../lib/qosMatchForm'
import { parseQosPolicies, qosPolicyPath, qosPolicyToOps, usesIsolationNode, type QosPolicyValues } from '../lib/qosPolicyForm'
import { useQueuedConfig } from './useQueuedConfig'
import { useRouterOptions } from './useRouterOptions'
import { useSystemInfo } from './useSystemInfo'

/** The QoS configuration with the queued changes. */
export function useQosConfig() {
  const { rows, node, loaded, isError } = useQueuedConfig('qos')
  const { tree, committed } = node((qos) => ({ tree: qos }), ['qos'])
  const usersOfPolicy = (name: string) => qosPolicyUsers(tree, name).join(', ')
  const interfaces = rows(parseQosInterfaces, ({ name }) => qosInterfacePath(name))
  const isolationNode = usesIsolationNode(useRouterOptions().has, useSystemInfo().data?.version)

  return {
    rows,
    loaded,
    isError,
    interfaces,
    /** Of all types, also of those without a form. */
    policies: rows(parseQosPolicies, ({ type, name }) => qosPolicyPath(type, name)),
    matchGroups: rows(parseQosMatchGroups, ({ name }) => qosMatchGroupPath(name)),
    /** The configuration on the router. */
    committed: committed.tree,
    problems: qosProblems(tree),
    /** VyOS only checks the policies while an interface uses one. */
    isChecked: interfaces.some(({ queued }) => queued !== 'deleted'),
    usersOfPolicy,
    /** What to queue for a policy on this version of VyOS. */
    policyToOps: (before: QosPolicyValues | undefined, after: QosPolicyValues) =>
      qosPolicyToOps(before, after, isolationNode),
    /** What stops working without a policy, if it is used. */
    policyWarning(name: string) {
      const users = usersOfPolicy(name)
      if (users) return `Still used by ${users}. VyOS rejects the commit until no interface uses the policy.`
    },
    usersOfMatchGroup: (name: string) => qosMatchGroupUsers(tree, name).join(', '),
  }
}
