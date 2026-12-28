import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function DiagnosticsLayout() {
  return <AreaLayout title="Diagnostics" help="Everything here runs on the router and changes nothing on it." tabs={AREA_TABS.diagnostics} />
}
