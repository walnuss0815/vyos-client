import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/dhcp/leases', label: 'Leases' },
  { to: '/dhcp/networks', label: 'Networks' },
]

export default function DHCPLayout() {
  return (
    <AreaLayout
      title="DHCP"
      help="IPv4 only. The DHCPv6 server is under Service."
      tabs={tabs}
    />
  )
}
