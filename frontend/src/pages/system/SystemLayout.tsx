import AreaLayout from '../../components/AreaLayout'
import { usePageExists } from '../../hooks/usePageExists'
import { AREA_TABS } from '../areaTabs'

export default function SystemLayout() {
  const exists = usePageExists()
  return <AreaLayout title="System" tabs={AREA_TABS.system.filter(({ to }) => exists(to))} />
}
