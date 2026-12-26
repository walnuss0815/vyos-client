import RouteMapSection from '../../components/policy/RouteMapSection'
import LoadError from '../../components/LoadError'
import { usePolicyConfig } from '../../hooks/usePolicyConfig'

export default function RouteMapsPage() {
  const { routeMaps, isLoading, isError } = usePolicyConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load policy configuration.</LoadError>

  return <RouteMapSection routeMaps={routeMaps} />
}
