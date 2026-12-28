import AreaLayout from '../../components/AreaLayout'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { AREA_TABS } from '../areaTabs'

export default function SystemLayout() {
  const { data: systemInfo } = useSystemInfo()
  // Self-upgrade is off by default; the tab says so before it is opened.
  const upgradesOff = systemInfo && !systemInfo.selfUpgradeEnabled

  return (
    <AreaLayout
      title="System"
      tabs={AREA_TABS.system.map((tab) =>
        upgradesOff && tab.to === '/system/upgrades' ? { ...tab, label: 'Upgrades (off)' } : tab,
      )}
    />
  )
}
