import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/high-availability/vrrp', label: 'VRRP' },
  { to: '/high-availability/conntrack-sync', label: 'Conntrack-sync' },
]

export default function HighAvailabilityLayout() {
  return (
    <AreaLayout
      title="High Availability"
      help="VRRP lets another router take over if this one fails. Conntrack-sync copies the open connections to it, so that they survive."
      tabs={tabs}
    />
  )
}
