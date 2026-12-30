import { Alert } from '@mantine/core'
import { useHasOption } from '../../hooks/useHasOption'
import { useIsSince } from '../../hooks/useIsSince'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child, childEntries } from '../../lib/configTree'
import {
  OSPF_REDISTRIBUTE_SOURCES,
  ospfAreaPath,
  ospfInterfacePath,
  ospfPath,
  parseOspf,
  parseOspfAreas,
  parseOspfInterfaces,
  type OspfVersion,
} from '../../lib/ospfForm'
import { areLabelsStuck, parseOspfSettings, RFC1583_PATH } from '../../lib/ospfSettingsForm'
import { neighborLossWarning } from '../../lib/routingNeighborState'
import { VRF_ROUTING_STAYS } from '../../lib/vrfForm'
import LoadState from '../LoadState'
import RedistributionSection from '../routing/RedistributionSection'
import Section from '../Section'
import ServiceSwitch from '../ServiceSwitch'
import OspfAreaSection from './OspfAreaSection'
import OspfInterfaceSection from './OspfInterfaceSection'
import OspfNeighbors from './OspfNeighbors'
import OspfSettings from './OspfSettings'

const NAMES = { ospf: 'OSPF', ospfv3: 'OSPFv3' }

/** Which OSPF a part of the page belongs to. */
export interface OspfScope {
  /** Where its routing protocols are, see VrfScope. */
  base: string[]
  vrf: string
  version: OspfVersion
  /** Such as "OSPFv3". */
  name: string
  /** Such as " in VRF red", or nothing for the router itself. */
  place: string
}

interface OspfProcessProps {
  version: OspfVersion
  base: string[]
  vrf: string
}

/** The page of one version of OSPF. */
export default function OspfProcess({ version, base, vrf }: OspfProcessProps) {
  // Not only this version: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig(base.join(' '))
  const conflict = useLabelConflict(version, vrf)
  // When this changed exactly is not known.
  const usesTablesInVrf = useIsSince(2026, 12)
  const scope: OspfScope = { base, vrf, version, name: NAMES[version], place: vrf && ` in VRF ${vrf}` }
  const name = scope.name + scope.place

  const path = ospfPath(base, version)
  const ospf = node((protocols) => parseOspf(protocols, version), path)
  const hasCompatible = useHasOption(ospfPath(base, 'ospf', ...RFC1583_PATH), 2026, 11)
  const settings = node((protocols) => parseOspfSettings(protocols, version, hasCompatible), path)
  const { committed } = node((protocols) => ({ areas: parseOspfAreas(protocols, version) }), path)
  const areas = rows(
    (protocols) => parseOspfAreas(protocols, version),
    (area) => ospfAreaPath(base, version, area.id),
  )
  const interfaces = rows(
    (protocols) => parseOspfInterfaces(protocols, version),
    (iface) => ospfInterfacePath(base, version, iface.name),
  )

  return (
    <LoadState loaded={loaded} isError={isError} error={`Failed to load the ${scope.name} configuration.`}>
      {conflict && ospf.enabled && (
        <Alert color="yellow" py="xs" mb="md">
          {conflict}
        </Alert>
      )}
      <ServiceSwitch
        name={name}
        path={path}
        service={ospf}
        warning={`${areLabelsStuck(settings.committed) ? 'First set the labels of segment routing for all routers to 16000 and 23999 and commit. Otherwise VyOS keeps the old ones, and rejects changes when OSPF is switched on again. ' : ''}${neighborLossWarning(`other ${scope.name} routers`)}${vrf && ` ${VRF_ROUTING_STAYS}`}`}
      >
        <div>
          {ospf.committed.enabled && <OspfNeighbors version={version} vrf={vrf} name={scope.name} />}
          <OspfAreaSection
            {...scope}
            passiveByDefault={settings.passive === 'default'}
            committedAreas={committed.areas}
            areas={areas}
            interfaces={interfaces}
          />
          <OspfInterfaceSection
            {...scope}
            passiveByDefault={settings.passive === 'default'}
            areas={areas}
            interfaces={interfaces}
          />
          <RedistributionSection
            protocol={name}
            root={base}
            path={[...path, 'redistribute']}
            rows={rows}
            sources={OSPF_REDISTRIBUTE_SOURCES[version]}
            maxMetric={16777214}
            metricTypes
            routeMaps
            needsRouteMaps
            tables={
              version === 'ospf'
                ? `The number of a table under Static Routes${vrf && ' of the router itself, without a VRF'}. OSPF announces its static routes.${vrf && !usesTablesInVrf ? ' This version of VyOS may announce none of them in a VRF.' : ''}`
                : undefined
            }
          />
          <Section title="Settings">
            <OspfSettings {...scope} settings={settings} hasCompatible={hasCompatible} />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}

/** What to know if the router has labels for MPLS and a VRF has OSPF too: FRR
 * then copies the options into the VRF, and can't remove them there. */
function useLabelConflict(version: OspfVersion, vrf: string): string | undefined {
  const router = useQueuedConfig('protocols').node((tree) => parseOspfSettings(tree, 'ospf'), ['protocols', 'ospf'])
  const { vrfs } = useQueuedConfig('vrf').node(
    (tree) => ({
      vrfs: childEntries(tree, 'name')
        .filter(([, node]) => child(child(node, 'protocols'), 'ospf') !== undefined)
        .map(([name]) => name),
    }),
    ['vrf'],
  )
  const others = vrf ? [vrf] : vrfs
  if (version !== 'ospf' || others.length === 0) return
  const options = [
    router.trafficEngineering && 'traffic engineering',
    router.segments.length > 0 && 'segment routing with prefixes',
    areLabelsStuck(router) && 'labels of its own for segment routing',
  ].filter(Boolean)
  if (options.length === 0) return
  return `The router itself uses ${options.join(' and ')}, and VRF ${others.join(', ')} has OSPF too. VyOS can't handle both: it rejects later changes to its routing until one of them is gone.`
}
