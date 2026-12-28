import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function LoadBalancingLayout() {
  return (
    <AreaLayout
      title="Load Balancing"
      help="WAN spreads outgoing traffic over several uplinks. HAProxy spreads incoming requests over several servers."
      tabs={AREA_TABS.loadBalancing}
    />
  )
}
