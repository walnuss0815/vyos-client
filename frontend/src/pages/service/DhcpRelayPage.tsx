import DhcpRelaySettings from '../../components/service/DhcpRelaySettings'
import LoadError from '../../components/LoadError'
import { useServiceConfig } from '../../hooks/useServiceConfig'

export default function DhcpRelayPage() {
  const { dhcpRelay, dhcpv6Relay, isLoading, isError } = useServiceConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load service configuration.</LoadError>

  return <DhcpRelaySettings v4={dhcpRelay} v6={dhcpv6Relay} />
}
