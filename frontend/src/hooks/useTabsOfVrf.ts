import { useSearchParams } from 'react-router-dom'

/** The tabs with the VRF that is chosen now in their address, see VrfScope. */
export function useTabsOfVrf(tabs: { to: string; label: string }[]) {
  const vrf = useSearchParams()[0].get('vrf')
  return vrf ? tabs.map((tab) => ({ ...tab, to: `${tab.to}?vrf=${encodeURIComponent(vrf)}` })) : tabs
}
