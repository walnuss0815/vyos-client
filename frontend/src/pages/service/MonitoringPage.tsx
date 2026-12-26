import MonitoringSettings from '../../components/service/MonitoringSettings'
import LoadError from '../../components/LoadError'
import { useServiceConfig } from '../../hooks/useServiceConfig'

export default function MonitoringPage() {
  const { monitoring, isLoading, isError } = useServiceConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load service configuration.</LoadError>

  return <MonitoringSettings config={monitoring} />
}
