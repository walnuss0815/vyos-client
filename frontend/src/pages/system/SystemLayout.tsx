import AreaLayout from '../../components/AreaLayout'
import { useSystemInfo } from '../../hooks/useSystemInfo'

export default function SystemLayout() {
  const { data: systemInfo } = useSystemInfo()
  // Self-upgrade is off by default; the tab says so before it is opened.
  const upgradesOff = systemInfo && !systemInfo.selfUpgradeEnabled

  return (
    <AreaLayout
      title="System"
      tabs={[
        { to: '/system/general', label: 'General' },
        { to: '/system/hardware', label: 'Hardware' },
        { to: '/system/users', label: 'Users' },
        { to: '/system/syslog', label: 'Syslog' },
        { to: '/system/history', label: 'History' },
        { to: '/system/power', label: 'Power' },
        { to: '/system/images', label: 'Images' },
        { to: '/system/upgrades', label: upgradesOff ? 'Upgrades (off)' : 'Upgrades' },
      ]}
    />
  )
}
