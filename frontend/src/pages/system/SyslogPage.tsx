import SyslogSection from '../../components/system/SyslogSection'
import LoadError from '../../components/LoadError'
import { useSystemConfig } from '../../hooks/useSystemConfig'

export default function SyslogPage() {
  const { syslog, isLoading, isError } = useSystemConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load system configuration.</LoadError>

  return <SyslogSection syslog={syslog} />
}
