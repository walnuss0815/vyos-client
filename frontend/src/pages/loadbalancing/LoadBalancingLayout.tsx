import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/load-balancing/wan', label: 'WAN' },
  { to: '/load-balancing/haproxy', label: 'HAProxy' },
]

export default function LoadBalancingLayout() {
  return (
    <AreaLayout
      title="Load Balancing"
      help="WAN spreads outgoing traffic over several uplinks. HAProxy spreads incoming requests over several servers."
      tabs={tabs}
    />
  )
}
