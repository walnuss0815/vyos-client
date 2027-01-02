import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function ConfigTreeLayout() {
  return (
    <AreaLayout
      title="Config Tree"
      help="The whole configuration, including what has no page of its own. Downloads have no queued changes, and passwords and keys are masked: for a full copy, use System > Backup."
      tabs={AREA_TABS.configTree}
    />
  )
}
