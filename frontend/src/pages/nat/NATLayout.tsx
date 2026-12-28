import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function NATLayout() {
  return (
    <AreaLayout
      title="NAT"
      help="For IPv4. Source rules change the sender of outgoing traffic, destination rules forward incoming traffic. A static rule ties an external address to an internal one, in both directions and for all protocols."
      tabs={AREA_TABS.nat}
    />
  )
}
