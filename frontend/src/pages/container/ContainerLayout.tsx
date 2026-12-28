import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function ContainerLayout() {
  return (
    <AreaLayout
      title="Container"
      help="Images are pulled and deleted immediately. All other changes are queued until you commit."
      tabs={AREA_TABS.container}
    />
  )
}
