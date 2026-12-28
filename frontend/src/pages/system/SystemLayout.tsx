import { useLocation } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { isSwitchedOn } from '../../lib/switchedPages'
import { AREA_TABS } from '../areaTabs'
import NotFoundPage from '../NotFoundPage'

export default function SystemLayout() {
  const { data: systemInfo } = useSystemInfo()
  const { pathname } = useLocation()

  if (systemInfo && !isSwitchedOn(pathname.replace(/\/$/, ''), systemInfo)) return <NotFoundPage />
  return <AreaLayout title="System" tabs={AREA_TABS.system.filter(({ to }) => isSwitchedOn(to, systemInfo))} />
}
