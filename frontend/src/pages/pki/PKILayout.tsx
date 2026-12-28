import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function PKILayout() {
  return (
    <AreaLayout
      title="PKI"
      help="Stores certificates and keys that you already have. It does not generate new ones."
      tabs={AREA_TABS.pki}
    />
  )
}
