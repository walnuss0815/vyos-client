import { useQueuedConfig } from '../../hooks/useQueuedConfig'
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
import LoadState from '../LoadState'
import RedistributionSection from '../routing/RedistributionSection'
import Section from '../Section'
import ServiceSwitch from '../ServiceSwitch'
import OspfAreaSection from './OspfAreaSection'
import OspfInterfaceSection from './OspfInterfaceSection'
import OspfNeighbors from './OspfNeighbors'
import OspfSettings from './OspfSettings'

const NAMES = { ospf: 'OSPF', ospfv3: 'OSPFv3' }

/** The page of one version of OSPF. */
export default function OspfProcess({ version }: { version: OspfVersion }) {
  // Not only this version: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig('protocols')
  const name = NAMES[version]

  const ospf = node((protocols) => parseOspf(protocols, version), ospfPath(version))
  const areas = rows(
    (protocols) => parseOspfAreas(protocols, version),
    (area) => ospfAreaPath(version, area.id),
  )
  const interfaces = rows(
    (protocols) => parseOspfInterfaces(protocols, version),
    (iface) => ospfInterfacePath(version, iface.name),
  )

  return (
    <LoadState loaded={loaded} isError={isError} error={`Failed to load the ${name} configuration.`}>
      <ServiceSwitch
        name={name}
        path={ospfPath(version)}
        service={ospf}
        warning={`The routes from other ${name} routers are gone. You can lose access to this app, and networks behind this router can become unreachable.`}
      >
        <div>
          {ospf.committed.enabled && <OspfNeighbors version={version} name={name} />}
          <OspfAreaSection version={version} name={name} areas={areas} interfaces={interfaces} />
          <OspfInterfaceSection version={version} name={name} areas={areas} interfaces={interfaces} />
          <RedistributionSection
            protocol={name}
            path={ospfPath(version, 'redistribute')}
            rows={rows}
            sources={OSPF_REDISTRIBUTE_SOURCES[version]}
            maxMetric={16777214}
            metricTypes
          />
          <Section title="Settings">
            <OspfSettings version={version} name={name} ospf={ospf} />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}
