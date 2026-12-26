import RegistryList from '../../components/container/RegistryList'
import LoadError from '../../components/LoadError'
import { useContainerConfig } from '../../hooks/useContainerConfig'

export default function RegistriesPage() {
  const { registries, isLoading, isError } = useContainerConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load container configuration.</LoadError>

  return <RegistryList registries={registries} isLoading={isLoading} />
}
