import ConntrackSyncSettings from '../../components/highavailability/ConntrackSyncSettings'
import ConntrackSyncStatusPanel from '../../components/highavailability/ConntrackSyncStatusPanel'
import LoadError from '../../components/LoadError'
import { useHAConfig } from '../../hooks/useHAConfig'

export default function ConntrackSyncPage() {
  const { conntrackSync, syncGroups, isLoading, isError } = useHAConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load High Availability configuration.</LoadError>

  return (
    <div>
      <ConntrackSyncStatusPanel />
      <ConntrackSyncSettings config={conntrackSync} vrrpSyncGroups={syncGroups} />
    </div>
  )
}
