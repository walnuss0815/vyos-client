import { Text } from '@mantine/core'
import { Outlet, useSearchParams } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'
import BgpStartForm from '../../components/bgp/BgpStartForm'
import CommitProblems from '../../components/CommitProblems'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import ServiceSwitch from '../../components/ServiceSwitch'
import { useBgp } from '../../hooks/useBgp'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { bgpPath, parseBgp, ROUTER_PROTOCOLS } from '../../lib/bgpForm'
import { parseBgpSettings } from '../../lib/bgpSettingsForm'
import { child, childEntries } from '../../lib/configTree'
import { keptEntries } from '../../lib/formFields'
import { AREA_TABS } from '../areaTabs'

/** BGP has too many settings for one page. */
export default function BgpLayout() {
  return <AreaLayout title="BGP" tabs={AREA_TABS.bgp} back={{ to: '/protocols', label: 'Protocols' }} />
}

/** The pages of BGP, once it is switched on. */
export function BgpPages({ root = ROUTER_PROTOCOLS }: { root?: string[] }) {
  const vrf = useSearchParams()[0].get('vrf')
  const { bgp, node, loaded, isError } = useBgp(root)
  const vrfConfig = useQueuedConfig('vrf')
  const vrfs = keptEntries(
    vrfConfig.rows(
      (vrf) =>
        childEntries(vrf, 'name')
          .filter(([, options]) => parseBgp(child(options, 'protocols')).enabled)
          .map(([name]) => ({ name })),
      ({ name }) => ['vrf', 'name', name, 'protocols', 'bgp'],
    ),
  ).map(({ name }) => name)
  const isRouterDeleted = root === ROUTER_PROTOCOLS && bgp.queued === 'deleted'
  const isBlocked = isRouterDeleted && vrfs.length > 0

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the BGP configuration.">
      {isRouterDeleted && vrfConfig.isError && !vrfConfig.loaded && (
        <LoadError>
          Failed to load the VRFs. BGP of the router has to stay as long as one of them uses BGP.
        </LoadError>
      )}
      {vrf && <Text size="sm" mb="md">This is BGP of the router itself, not of the VRF {vrf}.</Text>}
      <CommitProblems
        problems={isBlocked ? [`BGP of the router has to stay as long as a VRF uses BGP: ${vrfs.join(', ')}.`] : []}
      />
      <ServiceSwitch
        name="BGP"
        path={bgpPath(root)}
        service={bgp}
        start={(onClose) => (
          <BgpStartForm root={root} settings={node(parseBgpSettings, bgpPath(root))} onClose={onClose} />
        )}
        warning="All BGP sessions end, and the routes from the neighbors are gone. You can lose access to this app, and networks behind this router can become unreachable."
      >
        <div>
          <Outlet context={root} />
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}
