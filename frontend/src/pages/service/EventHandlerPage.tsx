import EventHandlerList from '../../components/service/EventHandlerList'
import LoadError from '../../components/LoadError'
import { useServiceConfig } from '../../hooks/useServiceConfig'

export default function EventHandlerPage() {
  const { eventHandler, isLoading, isError } = useServiceConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load service configuration.</LoadError>

  return <EventHandlerList config={eventHandler} />
}
