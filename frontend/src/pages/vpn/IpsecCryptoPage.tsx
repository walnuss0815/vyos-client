import IpsecCryptoGroups from '../../components/vpn/IpsecCryptoGroups'
import LoadError from '../../components/LoadError'
import { useVpnConfig } from '../../hooks/useVpnConfig'

export default function IpsecCryptoPage() {
  const { ipsec, isLoading, isError } = useVpnConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load VPN configuration.</LoadError>

  return <IpsecCryptoGroups config={ipsec} />
}
