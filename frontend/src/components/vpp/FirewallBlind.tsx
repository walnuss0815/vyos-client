import { Alert, Anchor } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

const To = ({ to, children }: { to: string; children: ReactNode }) => (
  <Anchor component={Link} to={to} inherit>
    {children}
  </Anchor>
)

/** What VPP takes out of the reach of the firewall of the router. */
export default function FirewallBlind() {
  return (
    <Alert color="yellow" py="xs" title="The firewall doesn't see traffic between cards of VPP">
      NAT, QoS and the counters of the interfaces don&apos;t see it either. Use the <To to="/system/vpp/acls">ACLs</To>,{' '}
      <To to="/system/vpp/nat44">NAT44</To> and <To to="/system/vpp/traffic-export">IPFIX or sFlow</To> of VPP instead:
      there is no replacement for QoS.
    </Alert>
  )
}
