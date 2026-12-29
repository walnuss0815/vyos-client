import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function HighAvailabilityLayout() {
  return (
    <AreaLayout
      title="High Availability"
      help="VRRP lets another router take over if this one fails. Virtual servers spread connections over several servers. Conntrack-sync copies the open connections to it, so that they survive."
      tabs={AREA_TABS.highAvailability}
    />
  )
}
