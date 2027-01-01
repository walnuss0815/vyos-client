import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function PKILayout() {
  return (
    <AreaLayout
      title="PKI"
      help="Stores certificates and keys on the router. CAs and certificates can also be generated here."
      tabs={AREA_TABS.pki}
    />
  )
}
