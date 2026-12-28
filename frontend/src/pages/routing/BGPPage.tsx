import { SimpleGrid } from '@mantine/core'
import BgpNetworksSection from '../../components/bgp/BgpNetworksSection'
import BgpOtherNeighbors from '../../components/bgp/BgpOtherNeighbors'
import BgpPeerSection from '../../components/bgp/BgpPeerSection'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import RedistributionSection from '../../components/routing/RedistributionSection'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useBgpNeighborStates } from '../../hooks/useBgpNeighborStates'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import {
  BGP_FAMILIES,
  BGP_REDISTRIBUTE_SOURCES,
  bgpNetworkPath,
  bgpPath,
  bgpPeerPath,
  bgpRedistributePath,
  bgpSettingsToOps,
  parseBgp,
  parseBgpNetworks,
  parseBgpPeers,
  systemAsError,
  type Bgp,
  type BgpPeerKind,
} from '../../lib/bgpForm'
import { ipAddressError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'

export default function BGPPage() {
  const { rows, node, loaded, isError } = useQueuedConfig('protocols')
  const states = useBgpNeighborStates()

  const bgp = node(parseBgp, bgpPath())
  const peers = (kind: BgpPeerKind) =>
    rows(
      (protocols) => parseBgpPeers(protocols, kind),
      (peer) => bgpPeerPath(kind, peer.name),
    )
  const neighbors = peers('neighbor')
  const peerGroups = peers('peer-group')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the BGP configuration.">
      <ServiceSwitch
        name="BGP"
        path={bgpPath()}
        service={bgp}
        start={(onClose) => <BgpSettings bgp={bgp} onClose={onClose} />}
        warning="All BGP sessions end, and the routes from the neighbors are gone. You can lose access to this app, and networks behind this router can become unreachable."
      >
        <div>
          {states.isError && <LoadError>Failed to load the state of the neighbors.</LoadError>}
          <BgpPeerSection kind="neighbor" neighbors={neighbors} peerGroups={peerGroups} stateOf={states.stateOf} />
          {states.others.length > 0 && <BgpOtherNeighbors neighbors={states.others} />}
          <BgpPeerSection kind="peer-group" neighbors={neighbors} peerGroups={peerGroups} />
          <BgpNetworksSection networks={rows(parseBgpNetworks, (network) => bgpNetworkPath(network.prefix))} />
          {BGP_FAMILIES.map(({ key, label }) => (
            <RedistributionSection
              key={key}
              title={`Redistribution, ${label}`}
              protocol={`BGP ${label}`}
              path={bgpRedistributePath(key)}
              rows={rows}
              sources={BGP_REDISTRIBUTE_SOURCES[key]}
              maxMetric={4294967295}
            />
          ))}
          <Section title="Settings">
            <BgpSettings bgp={bgp} />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}

function BgpSettings({ bgp, onClose }: { bgp: QueuedNode<Bgp>; onClose?: () => void }) {
  return (
    <SettingsForm target="BGP" saved={bgp} committed={bgp.committed} toOps={bgpSettingsToOps} onClose={onClose}>
      {({ values, update, submitted }) => (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="System AS"
            required
            inputMode="numeric"
            placeholder="64512"
            value={values.systemAs}
            onChange={(systemAs) => update('systemAs', systemAs)}
            error={(submitted && !values.systemAs.trim() && 'Enter the AS number.') || systemAsError(values.systemAs)}
            hint="The number of your own network. Changing it restarts all sessions."
          />
          <TextField
            label="Router ID"
            placeholder="automatic"
            value={values.routerId}
            onChange={(routerId) => update('routerId', routerId)}
            error={ipAddressError(values.routerId, 'IPv4')}
            hint="Identifies this router, so it has to be unique among its neighbors. It looks like an IPv4 address, but doesn't have to be one of the router."
          />
        </SimpleGrid>
      )}
    </SettingsForm>
  )
}
