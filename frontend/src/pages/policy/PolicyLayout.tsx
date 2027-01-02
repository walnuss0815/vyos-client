import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function PolicyLayout() {
  return (
    <AreaLayout
      title="Policy"
      help="Lists and route maps only have an effect where something uses them, such as BGP or OSPF."
      tabs={AREA_TABS.policy}
    />
  )
}
