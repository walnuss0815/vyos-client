import BroadcastRelayList from '../../components/service/BroadcastRelayList'
import LoadError from '../../components/LoadError'
import { useServiceConfig } from '../../hooks/useServiceConfig'

export default function BroadcastRelayPage() {
  const { broadcastRelay, isLoading, isError } = useServiceConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load service configuration.</LoadError>

  return <BroadcastRelayList config={broadcastRelay} />
}
