import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/interfaces/live', label: 'Live State' },
  { to: '/interfaces/neighbors', label: 'Neighbors' },
  { to: '/interfaces/ethernet', label: 'Ethernet' },
  { to: '/interfaces/bonding', label: 'Bonding' },
  { to: '/interfaces/bridge', label: 'Bridge' },
  { to: '/interfaces/vrfs', label: 'VRFs' },
]

export default function InterfacesLayout() {
  return <AreaLayout title="Interfaces" tabs={tabs} />
}
