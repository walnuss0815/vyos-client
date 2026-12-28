import AreaLayout from '../../components/AreaLayout'
import { AREA_TABS } from '../areaTabs'

export default function ConfigTreeLayout() {
  return (
    <AreaLayout
      title="Config Tree"
      help="The whole configuration, including what has no page of its own. Downloads contain the configuration on the router, without queued changes. Passwords and keys are masked in them, so they can't be imported again. A full backup is under System > Backup."
      tabs={AREA_TABS.configTree}
    />
  )
}
