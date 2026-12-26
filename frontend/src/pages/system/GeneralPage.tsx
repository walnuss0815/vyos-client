import SystemGeneralSettings from '../../components/system/SystemGeneralSettings'
import StaticHostMappingList from '../../components/system/StaticHostMappingList'
import LoadError from '../../components/LoadError'
import { useSystemConfig } from '../../hooks/useSystemConfig'

export default function GeneralPage() {
  const { general, staticHostMappings, isLoading, isError } = useSystemConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load system configuration.</LoadError>

  return (
    <div className="space-y-6">
      <SystemGeneralSettings settings={general} />
      <StaticHostMappingList mappings={staticHostMappings} />
    </div>
  )
}
