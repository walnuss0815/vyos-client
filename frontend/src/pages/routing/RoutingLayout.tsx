import { useSearchParams } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function RoutingLayout() {
  // The VRF stays chosen on the next tab, see VrfScope.
  const vrf = useSearchParams()[0].get('vrf')
  const query = vrf ? `?vrf=${encodeURIComponent(vrf)}` : ''
  return <AreaLayout title="Protocols" tabs={AREA_TABS.protocols.map((tab) => ({ ...tab, to: tab.to + query }))} />
}
