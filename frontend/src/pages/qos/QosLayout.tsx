import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/qos/policies', label: 'Policies' },
  { to: '/qos/interfaces', label: 'Interfaces' },
  { to: '/qos/match-groups', label: 'Match Groups' },
]

/** VyOS renamed `traffic-policy` to `qos`; the title keeps the better
 * known name. */
export default function QosLayout() {
  return (
    <AreaLayout
      title="Traffic Policy / QoS"
      help="A policy has no effect until it is assigned to an interface."
      tabs={tabs}
    />
  )
}
