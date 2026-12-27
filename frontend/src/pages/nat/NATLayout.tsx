import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/nat/source', label: 'Source' },
  { to: '/nat/destination', label: 'Destination' },
  { to: '/nat/static', label: 'Static' },
]

export default function NATLayout() {
  return (
    <AreaLayout
      title="NAT"
      help="IPv4 only (NAT44)."
      tabs={tabs}
    />
  )
}
