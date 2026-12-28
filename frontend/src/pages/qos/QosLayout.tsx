import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function QosLayout() {
  return (
    <AreaLayout
      title="QoS"
      help="A policy has no effect until it is assigned to an interface."
      tabs={AREA_TABS.qos}
    />
  )
}
