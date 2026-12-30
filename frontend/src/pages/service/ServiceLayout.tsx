import { matchPath, useLocation } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'
import { useTabsOfVrf } from '../../hooks/useTabsOfVrf'
import { SERVICE_PAGES } from '../areaTabs'

/** The frame of the list of services, and of each service in it. */
export default function ServiceLayout() {
  const { pathname } = useLocation()
  const page = SERVICE_PAGES.find(({ to }) => matchPath({ path: to, end: false }, pathname))
  const tabs = page?.tabs ?? []
  const tabsOfVrf = useTabsOfVrf(tabs)
  if (!page) return <AreaLayout title="Service" />
  return <AreaLayout title={page.title} tabs={page.to === '/service/dhcp-server' ? tabsOfVrf : page.tabs} back={{ to: '/service', label: 'All services' }} />
}
