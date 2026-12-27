import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/routes/live', label: 'Live Routes' },
  { to: '/routes/static', label: 'Static Routes' },
  { to: '/routes/bgp', label: 'BGP' },
  { to: '/routes/ospf', label: 'OSPF' },
]

export default function RoutingLayout() {
  return <AreaLayout title="Routing" tabs={tabs} />
}
