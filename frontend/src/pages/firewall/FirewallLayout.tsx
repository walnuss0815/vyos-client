import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/firewall/zones', label: 'Zones' },
  { to: '/firewall/rulesets', label: 'Rulesets' },
  { to: '/firewall/groups', label: 'Groups' },
  { to: '/firewall/global-options', label: 'Global Options' },
]

export default function FirewallLayout() {
  return <AreaLayout title="Firewall" tabs={tabs} />
}
