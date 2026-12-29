import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function NATLayout() {
  return (
    <AreaLayout
      title="NAT"
      help="Source, destination and static rules are for IPv4. Source rules change the sender of outgoing traffic, destination rules forward incoming traffic. A static rule ties an external address to an internal one, in both directions and for all protocols. NAT66 does the same for IPv6, which normally needs no NAT. NAT64 lets devices that only have IPv6 reach IPv4 servers. CGNAT is for providers."
      tabs={AREA_TABS.nat}
    />
  )
}
