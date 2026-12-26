import HttpsSettings from '../../components/service/HttpsSettings'
import LoadError from '../../components/LoadError'
import { useServiceConfig } from '../../hooks/useServiceConfig'

export default function HttpsPage() {
  const { https, isLoading, isError } = useServiceConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load service configuration.</LoadError>

  return <HttpsSettings config={https} />
}
