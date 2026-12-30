import { Alert } from '@mantine/core'
import { useDhcpServer } from '../../hooks/useDhcpServer'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child, childEntries } from '../../lib/configTree'
import { dhcpScopeWarnings } from '../../lib/dhcpScope'
import { dhcpServerProblems } from '../../lib/dhcpServerProblems'
import { dhcpServerPath } from '../../lib/serviceDhcpServerForm'
import CommitProblems from '../CommitProblems'

/** Why the next commit of the DHCP server would fail, or devices would get
 * nothing from it, for each of its pages. */
export default function DhcpServerProblems() {
  const { base, vrf, node } = useDhcpServer()
  const router = useQueuedConfig('service').node((service) => ({ server: child(service, 'dhcp-server') }), ['service'])
  const { vrfs } = useQueuedConfig('vrf').node((tree) => ({ vrfs: childEntries(tree, 'name') }), ['vrf'])
  const { interfaces } = useQueuedConfig('interfaces').node((interfaces) => ({ interfaces }), ['interfaces'])

  const { problems } = node((service) => ({ problems: dhcpServerProblems(service) }), dhcpServerPath(base))
  const servers = Object.fromEntries([
    ['', router.server],
    ...vrfs.map(([name, tree]) => [name, child(child(tree, 'service'), 'dhcp-server')]),
  ])
  const warnings = dhcpScopeWarnings(vrf, servers, interfaces)

  return (
    <>
      <CommitProblems problems={problems} />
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
