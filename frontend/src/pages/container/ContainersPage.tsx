import ContainerList from '../../components/container/ContainerList'
import LoadError from '../../components/LoadError'
import { useContainerConfig } from '../../hooks/useContainerConfig'

export default function ContainersPage() {
  const { containers, networks, isLoading, isError } = useContainerConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load container configuration.</LoadError>

  return <ContainerList containers={containers} networks={networks} isLoading={isLoading} />
}
