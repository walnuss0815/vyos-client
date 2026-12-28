import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function PolicyLayout() {
  return (
    <AreaLayout
      title="Policy"
      help="Lists and route maps have no effect on their own, only where something else uses them, such as BGP or OSPF. Local routes and policy routes work on their own: they send matching traffic through another routing table, before the normal routing."
      tabs={AREA_TABS.policy}
    />
  )
}
