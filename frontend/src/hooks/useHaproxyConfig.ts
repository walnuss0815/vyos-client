import { keptEntries } from '../lib/formFields'
import {
  haproxyBackendPath,
  haproxyPath,
  haproxyProblems,
  haproxyServicePath,
  parseHaproxyBackends,
  parseHaproxyServices,
  servicesUsing,
} from '../lib/loadBalancingHaproxyForm'
import { useQueuedConfig } from './useQueuedConfig'

/** The configuration of HAProxy with the queued changes. */
export function useHaproxyConfig() {
  const { rows, node, loaded, isError } = useQueuedConfig('load-balancing')
  const services = rows(parseHaproxyServices, ({ name }) => haproxyServicePath(name))
  const backends = rows(parseHaproxyBackends, ({ name }) => haproxyBackendPath(name))
  const { problems, queued, committed } = node(
    (tree) => ({ problems: haproxyProblems(tree), isOn: parseHaproxyServices(tree).length > 0 }),
    haproxyPath(),
  )

  /** Such as "service web, service shop". */
  const usersOf = (backend: string) =>
    servicesUsing(backend, services)
      .map(({ name }) => `service ${name}`)
      .join(', ')

  return {
    node,
    loaded,
    isError,
    services,
    backends,
    /** Those that will exist after the commit. */
    keptServices: keptEntries(services),
    keptBackends: keptEntries(backends),
    problems,
    queued,
    /** Whether it runs on the router now. */
    isOn: committed.isOn,
    usersOf,
    /** What stops working without a backend, if it is used. */
    backendWarning(backend: string) {
      const users = usersOf(backend)
      if (users) return `Still used by ${users}. HAProxy stops working after the commit unless you change that too.`
    },
  }
}
