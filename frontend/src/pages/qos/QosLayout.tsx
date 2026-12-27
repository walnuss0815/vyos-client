import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/qos/policies', label: 'Policies' },
  { to: '/qos/interfaces', label: 'Interfaces' },
  { to: '/qos/match-groups', label: 'Match Groups' },
]

export default function QosLayout() {
  return (
    <AreaLayout
      title="QoS"
      help="A policy has no effect until it is assigned to an interface."
      tabs={tabs}
    />
  )
}
