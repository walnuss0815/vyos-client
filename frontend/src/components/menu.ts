import IconArrowsExchange from '@tabler/icons-react/icons/IconArrowsExchange'
import IconBox from '@tabler/icons-react/icons/IconBox'
import IconCertificate from '@tabler/icons-react/icons/IconCertificate'
import IconFileText from '@tabler/icons-react/icons/IconFileText'
import IconFolder from '@tabler/icons-react/icons/IconFolder'
import IconGauge from '@tabler/icons-react/icons/IconGauge'
import IconHeartbeat from '@tabler/icons-react/icons/IconHeartbeat'
import IconLayoutDashboard from '@tabler/icons-react/icons/IconLayoutDashboard'
import IconListCheck from '@tabler/icons-react/icons/IconListCheck'
import IconListTree from '@tabler/icons-react/icons/IconListTree'
import IconNetwork from '@tabler/icons-react/icons/IconNetwork'
import IconRoute from '@tabler/icons-react/icons/IconRoute'
import IconScale from '@tabler/icons-react/icons/IconScale'
import IconServerCog from '@tabler/icons-react/icons/IconServerCog'
import IconSettings from '@tabler/icons-react/icons/IconSettings'
import IconShieldLock from '@tabler/icons-react/icons/IconShieldLock'
import IconStethoscope from '@tabler/icons-react/icons/IconStethoscope'
import IconWall from '@tabler/icons-react/icons/IconWall'

export const dashboard = { to: '/', label: 'Dashboard', icon: IconLayoutDashboard }

export const menuGroups = [
  {
    label: 'Network',
    items: [
      { to: '/interfaces', label: 'Interfaces', icon: IconNetwork },
      { to: '/protocols', label: 'Protocols', icon: IconRoute },
      { to: '/load-balancing', label: 'Load Balancing', icon: IconScale },
      { to: '/qos', label: 'QoS', icon: IconGauge },
      { to: '/high-availability', label: 'High Availability', icon: IconHeartbeat },
    ],
  },
  {
    label: 'Security',
    items: [
      { to: '/firewall', label: 'Firewall', icon: IconWall },
      { to: '/nat', label: 'NAT', icon: IconArrowsExchange },
      { to: '/vpn', label: 'VPN', icon: IconShieldLock },
      { to: '/policy', label: 'Policy', icon: IconListCheck },
      { to: '/pki', label: 'PKI', icon: IconCertificate },
    ],
  },
  {
    label: 'Services',
    items: [
      { to: '/service', label: 'Service', icon: IconServerCog },
      { to: '/container', label: 'Container', icon: IconBox },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/system', label: 'System', icon: IconSettings },
      { to: '/diagnostics', label: 'Diagnostics', icon: IconStethoscope },
      { to: '/logs', label: 'Logs', icon: IconFileText },
      { to: '/files', label: 'Files', icon: IconFolder },
      { to: '/config-tree', label: 'Config Tree', icon: IconListTree },
    ],
  },
]

export const menuItems = [dashboard, ...menuGroups.flatMap((group) => group.items)]
