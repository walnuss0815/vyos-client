import { Outlet } from 'react-router-dom'
import VrfScope from '../../components/VrfScope'
import type { DhcpScope } from '../../hooks/useDhcpServer'

/** The pages of the DHCP server or the DHCPv6 server, of the router itself or of
 * the chosen VRF. */
export default function DhcpServerPages() {
  return (
    <VrfScope node="service">{(base, vrf) => <Outlet context={{ base, vrf } satisfies DhcpScope} />}</VrfScope>
  )
}
