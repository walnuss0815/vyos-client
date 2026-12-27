import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/protocols/live', label: 'Live Routes' },
  { to: '/protocols/static', label: 'Static Routes' },
  { to: '/protocols/bgp', label: 'BGP' },
  { to: '/protocols/ospf', label: 'OSPF' },
  { to: '/protocols/ospfv3', label: 'OSPFv3' },
]

export default function RoutingLayout() {
  return <AreaLayout title="Protocols" tabs={tabs} />
}
