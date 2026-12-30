import { Alert } from '@mantine/core'
import { Outlet } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'
import BgpStartForm from '../../components/bgp/BgpStartForm'
import CommitProblems from '../../components/CommitProblems'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import VrfScope from '../../components/VrfScope'
import ServiceSwitch from '../../components/ServiceSwitch'
import { useBgp } from '../../hooks/useBgp'
import { useBgpByVrf } from '../../hooks/useBgpByVrf'
import { useRoutesAdvice } from '../../hooks/useRoutesAdvice'
import { useTabsOfVrf } from '../../hooks/useTabsOfVrf'
import { useVrfNames } from '../../hooks/useVrfNames'
import { bgpPath, inVrf } from '../../lib/bgpForm'
import { bgpNetworkPath, parseBgpNetworks } from '../../lib/bgpNetworkForm'
import { parseBgpSettings } from '../../lib/bgpSettingsForm'
import { importersOf, ROUTER } from '../../lib/bgpVrfRoutes'
import { asString, child } from '../../lib/configTree'
import { VRF_ROUTING_STAYS } from '../../lib/vrfForm'
import { AREA_TABS } from '../areaTabs'

/** BGP has too many settings for one page. */
export default function BgpLayout() {
  return <AreaLayout title="BGP" tabs={useTabsOfVrf(AREA_TABS.bgp)} back={{ to: '/protocols', label: 'Protocols' }} />
}

/** The pages of BGP, of the router itself or of the chosen VRF. */
export function BgpPages() {
  return <VrfScope>{(root, vrf) => <BgpOf root={root} vrf={vrf} />}</VrfScope>
}

/** The pages of one BGP, once it is switched on. */
function BgpOf({ root, vrf }: { root: string[]; vrf: string }) {
  const { bgp, node, rows, loaded, isError } = useBgp(root)
  const { bgps, committed, isError: isUseUnknown } = useBgpByVrf()
  const advice = useRoutesAdvice(root)
  // VRFs that go with the same commit had BGP until then.
  const hasVrfs = useVrfNames().length > 0 || Object.keys(committed).some((name) => name !== ROUTER)
  const hasVpnNetworks = rows(parseBgpNetworks, (network) => bgpNetworkPath(root, network)).some(
    ({ kind }) => kind === 'vpn',
  )
  const isLast = Object.keys(bgps).every((name) => name === (vrf || ROUTER))
  const vrfs = Object.keys(bgps).filter((name) => name !== ROUTER)
  const [importers, committedImporters] = [bgps, committed].map((all) =>
    importersOf(all, vrf || ROUTER)
      .map((name) => (name === ROUTER ? 'the router itself' : `VRF ${name}`))
      .join(', '),
  )

  function problems() {
    if (bgp.queued !== 'deleted') return []
    if (!vrf) {
      return vrfs.length > 0 ? [`BGP of the router has to stay as long as a VRF uses BGP: ${vrfs.join(', ')}.`] : []
    }
    return importers ? [`BGP of VRF ${vrf} has to stay as long as others take over its routes: ${importers}.`] : []
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the BGP configuration.">
      {bgp.queued === 'deleted' && isUseUnknown && (
        <LoadError>
          {vrf
            ? 'Failed to load the other BGP configuration. BGP of this VRF has to stay as long as others take over its routes.'
            : 'BGP of the router has to stay as long as a VRF uses BGP, which is not known now.'}
        </LoadError>
      )}
      <CommitProblems problems={problems()} />
      {/* The routing service of VyOS forgets their other imports too. */}
      {bgp.queued === 'deleted' && vrf && !importers && committedImporters && (
        <Alert color="yellow" py="xs" mb="md" title="Better use two commits">
          Routes from here are still in use: {committedImporters}. If both changes are in one commit, all routes from other
          VRFs are missing there afterwards. Restore this BGP, commit, and then remove it.
        </Alert>
      )}
      <ServiceSwitch
        name={`BGP${inVrf(root)}`}
        path={bgpPath(root)}
        service={bgp}
        start={(onClose) => (
          <BgpStartForm
            root={root}
            routerAs={vrf && asString(child(bgps[ROUTER], 'system-as'))}
            settings={node(parseBgpSettings, bgpPath(root))}
            onClose={onClose}
          />
        )}
        warning={[
          vrf
            ? `All BGP sessions end, and the routes from neighbors and other VRFs are gone${advice} ${VRF_ROUTING_STAYS}`
            : 'All BGP sessions end, and the routes from the neighbors are gone. You can lose access to this app, and networks behind this router can become unreachable.',
          isLast &&
            (hasVrfs || hasVpnNetworks) &&
            'If VRFs used BGP or it had networks for VPNs since the last start of the router, restart it before you switch BGP on again, because the routing service of VyOS can crash otherwise.',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <div>
          <Outlet context={root} />
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}
