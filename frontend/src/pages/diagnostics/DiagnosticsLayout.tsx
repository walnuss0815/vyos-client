import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/diagnostics/ping', label: 'Ping' },
  { to: '/diagnostics/traceroute', label: 'Traceroute' },
  { to: '/diagnostics/connections', label: 'Connections' },
  { to: '/diagnostics/processes', label: 'Processes' },
]

export default function DiagnosticsLayout() {
  return <AreaLayout title="Diagnostics" help="Everything here runs on the router and changes nothing on it." tabs={tabs} />
}
