import NetworkList from '../../components/container/NetworkList'
import LoadError from '../../components/LoadError'
import { useContainerConfig } from '../../hooks/useContainerConfig'

export default function NetworksPage() {
  const { networks, isLoading, isError } = useContainerConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load container configuration.</LoadError>

  return <NetworkList networks={networks} isLoading={isLoading} />
}
