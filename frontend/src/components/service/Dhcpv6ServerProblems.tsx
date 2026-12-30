import { Alert } from '@mantine/core'
import { useAllDhcpServers, useDhcpv6Server } from '../../hooks/useDhcpServer'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child, childEntries } from '../../lib/configTree'
import { dhcpv6NetworkProblems, dhcpv6ScopeWarnings } from '../../lib/dhcpv6Scope'
import { dhcpv6ServerPath, parseDhcpv6Networks } from '../../lib/serviceDhcpv6ServerForm'
import CommitProblems from '../CommitProblems'
import LoadError from '../LoadError'

/** Why the next commit of the DHCPv6 server would fail, or devices would have
 * problems with it, for each of its pages. */
export default function Dhcpv6ServerProblems() {
  const { base, vrf, node, dhcpv6Server } = useDhcpv6Server()
  const { servers, interfaces, isUnknown } = useAllDhcpServers('dhcpv6-server')
  const { networks } = node(
    (service) => ({ networks: parseDhcpv6Networks(child(service, 'dhcpv6-server')) }),
    dhcpv6ServerPath(base),
  )
  const isAllDisabled = networks.length > 0 && networks.every(({ disabled }) => disabled)
  const { routes } = useQueuedConfig('vrf').node((tree) => {
    const protocols = child(child(child(tree, 'name'), vrf), 'protocols')
    return { routes: childEntries(child(protocols, 'static'), 'route6').map(([prefix]) => prefix) }
  }, ['vrf'])
  const warnings = dhcpv6ScopeWarnings(vrf, servers, interfaces, routes)

  return (
    <>
      <CommitProblems
        problems={
          dhcpv6Server.disabled
            ? []
            : [
                ...(isAllDisabled
                  ? ['All DHCPv6 networks are disabled. Enable one of them, or pause the server instead.']
                  : []),
                ...dhcpv6NetworkProblems(networks),
              ]
        }
      />
      {isUnknown && (
        <LoadError>Failed to load the interfaces and the other servers, so problems with them don't show here.</LoadError>
      )}
      {warnings.length > 0 && (
        <Alert color="yellow" py="xs" mb="md" title="VyOS accepts this, but it may not work as you expect">
          {warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </Alert>
      )}
    </>
  )
}
