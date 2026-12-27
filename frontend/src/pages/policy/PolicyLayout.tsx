import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/policy/prefix-lists', label: 'Prefix Lists' },
  { to: '/policy/lists', label: 'Lists' },
  { to: '/policy/route-maps', label: 'Route Maps' },
  { to: '/policy/local-route', label: 'Local Route' },
]

export default function PolicyLayout() {
  return (
    <AreaLayout
      title="Policy"
      help="Lists and route maps have no effect on their own, only where something else uses them, such as BGP or OSPF."
      tabs={tabs}
    />
  )
}
