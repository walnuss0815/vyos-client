import { Alert } from '@mantine/core'
import { useAllDhcpServers, useDhcpv6Server } from '../../hooks/useDhcpServer'
import { child } from '../../lib/configTree'
import { dhcpv6ScopeWarnings } from '../../lib/dhcpv6Scope'
import { dhcpv6ServerPath, parseDhcpv6Networks } from '../../lib/serviceDhcpv6ServerForm'
import CommitProblems from '../CommitProblems'

/** Why the next commit of the DHCPv6 server would fail, or devices would have
 * problems with it, for each of its pages. */
export default function Dhcpv6ServerProblems() {
  const { base, vrf, node, dhcpv6Server } = useDhcpv6Server()
  const { servers, interfaces } = useAllDhcpServers('dhcpv6-server')
  const { networks } = node(
    (service) => ({ networks: parseDhcpv6Networks(child(service, 'dhcpv6-server')) }),
    dhcpv6ServerPath(base),
  )
  const isAllDisabled = networks.length > 0 && networks.every(({ disabled }) => disabled)
  const warnings = dhcpv6ScopeWarnings(vrf, servers, interfaces)

  return (
    <>
      <CommitProblems
        problems={
          isAllDisabled && !dhcpv6Server.disabled
            ? ['All DHCPv6 networks are disabled. Enable one of them, or pause the server instead.']
            : []
        }
      />
      {warnings.length > 0 && (
        <Alert color="yellow" py="xs" mb="md" title="VyOS accepts this, but it doesn't work as expected">
          {warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </Alert>
      )}
    </>
  )
}
