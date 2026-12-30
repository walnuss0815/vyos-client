import AreaLayout from '../../components/AreaLayout'
import { useTabsOfVrf } from '../../hooks/useTabsOfVrf'
import { AREA_TABS } from '../areaTabs'

export default function RoutingLayout() {
  return <AreaLayout title="Protocols" tabs={useTabsOfVrf(AREA_TABS.protocols)} />
}
