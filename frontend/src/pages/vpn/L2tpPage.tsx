import AccelPppServer from '../../components/vpn/AccelPppServer'
import LoadError from '../../components/LoadError'
import { useVpnConfig } from '../../hooks/useVpnConfig'

export default function L2tpPage() {
  const { l2tp, isLoading, isError } = useVpnConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load VPN configuration.</LoadError>

  return <AccelPppServer kind="l2tp" config={l2tp} />
}
