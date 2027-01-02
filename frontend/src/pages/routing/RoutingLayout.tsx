import AreaLayout from '../../components/AreaLayout'
import { usePageExists } from '../../hooks/usePageExists'
import { useTabsOfVrf } from '../../hooks/useTabsOfVrf'
import { AREA_TABS } from '../areaTabs'

export default function RoutingLayout() {
  const exists = usePageExists()
  const tabs = useTabsOfVrf(AREA_TABS.protocols)
  return <AreaLayout title="Protocols" tabs={tabs.filter(({ to }) => exists(to))} />
}
