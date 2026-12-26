import QosInterfaceBindingsList from '../../components/qos/QosInterfaceBindingsList'
import LoadError from '../../components/LoadError'
import { useQosConfig } from '../../hooks/useQosConfig'

export default function InterfacesPage() {
  const qos = useQosConfig()

  if (qos.isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (qos.isError) return <LoadError>Failed to load QoS configuration.</LoadError>

  return <QosInterfaceBindingsList qos={qos} />
}
