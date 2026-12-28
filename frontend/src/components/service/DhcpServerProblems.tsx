import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { dhcpServerProblems } from '../../lib/dhcpServerProblems'
import CommitProblems from '../CommitProblems'

/** Why the next commit of the DHCP server would fail, for each of its pages. */
export default function DhcpServerProblems() {
  const { node } = useQueuedConfig('service')
  const { problems } = node((service) => ({ problems: dhcpServerProblems(service) }), ['service', 'dhcp-server'])
  return <CommitProblems problems={problems} />
}
