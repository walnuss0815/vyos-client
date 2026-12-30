import { matchPath, useLocation } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'
import { usePageExists } from '../../hooks/usePageExists'
import { useTabsOfVrf } from '../../hooks/useTabsOfVrf'
import { SERVICE_PAGES } from '../areaTabs'

/** These have a choice of the VRF, see DhcpServerPages. */
const IN_VRFS = ['/service/dhcp-server', '/service/dhcpv6-server']

/** The frame of the list of services, and of each service in it. */
export default function ServiceLayout() {
  const { pathname } = useLocation()
  const page = SERVICE_PAGES.find(({ to }) => matchPath({ path: to, end: false }, pathname))
  const exists = usePageExists()
  const tabs = page?.tabs?.filter(({ to }) => exists(to))
  const tabsOfVrf = useTabsOfVrf(tabs ?? [])
  if (!page) return <AreaLayout title="Service" />
  return (
    <AreaLayout
      title={page.title}
      tabs={IN_VRFS.includes(page.to) ? tabsOfVrf : tabs}
      back={{ to: '/service', label: 'All services' }}
    />
  )
}
