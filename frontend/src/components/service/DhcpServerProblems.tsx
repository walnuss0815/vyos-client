import { Alert } from '@mantine/core'
import { useAllDhcpServers, useDhcpServer } from '../../hooks/useDhcpServer'
import { dhcpScopeWarnings } from '../../lib/dhcpScope'
import { dhcpServerProblems } from '../../lib/dhcpServerProblems'
import { dhcpServerPath } from '../../lib/serviceDhcpServerForm'
import CommitProblems from '../CommitProblems'
import LoadError from '../LoadError'

/** Why the next commit of the DHCP server would fail, or devices would get
 * nothing from it, for each of its pages. */
export default function DhcpServerProblems() {
  const { base, vrf, node } = useDhcpServer()
  const { servers, interfaces, isUnknown } = useAllDhcpServers('dhcp-server')

  const { problems } = node((service) => ({ problems: dhcpServerProblems(service) }), dhcpServerPath(base))
  const warnings = dhcpScopeWarnings(vrf, servers, interfaces)

  return (
    <>
      <CommitProblems problems={problems} />
      {isUnknown && (
        <LoadError>Failed to load the interfaces and the other servers, so problems with them don't show here.</LoadError>
      )}
      {warnings.length > 0 && (
        <Alert color="yellow" py="xs" mb="md" title="Devices can stay without an address">
          {warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </Alert>
      )}
    </>
  )
}
