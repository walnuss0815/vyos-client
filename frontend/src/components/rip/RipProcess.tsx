import { Text } from '@mantine/core'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import {
  parseRip,
  parseRipInterfaces,
  RIP_NAMES,
  RIP_REDISTRIBUTE_SOURCES,
  ripPath,
  type RipInterface,
  type RipVersion,
} from '../../lib/ripForm'
import { neighborLossWarning } from '../../lib/routingNeighborState'
import { compareNames } from '../../lib/sortable'
import { getRipNeighbors, type RipNeighbor } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import EntryList from '../EntryList'
import LoadState from '../LoadState'
import RedistributionSection from '../routing/RedistributionSection'
import Section from '../Section'
import ServiceSwitch from '../ServiceSwitch'
import StatusPanel from '../StatusPanel'
import RipInterfaceForm from './RipInterfaceForm'
import RipSettings from './RipSettings'

const ABOUT: Record<RipVersion, string> = {
  rip: 'Exchanges IPv4 routes with old or very simple routers that know no other protocol. A home network rarely needs it: between newer routers, OSPF notices failures faster.',
  ripng:
    'RIP for IPv6: exchanges routes with simple routers that know no other protocol. A home network rarely needs it: between newer routers, OSPFv3 notices failures faster.',
}

/** The page of RIP or RIPng. */
export default function RipProcess({ version }: { version: RipVersion }) {
  // Not only this version: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig('protocols')
  const name = RIP_NAMES[version]

  const rip = node((protocols) => parseRip(protocols, version), ripPath(version))
  const interfaces = rows(
    (protocols) => parseRipInterfaces(protocols, version),
    (iface) => ripPath(version, 'interface', iface.name),
  )

  return (
    <LoadState loaded={loaded} isError={isError} error={`Failed to load the ${name} configuration.`}>
      <Text size="sm" mb="md">
        {ABOUT[version]}
      </Text>
      <ServiceSwitch
        name={name}
        path={ripPath(version)}
        service={rip}
        warning={neighborLossWarning(`other ${name} routers`)}
      >
        <div>
          {rip.committed.enabled && <Neighbors version={version} />}
          <EntryList
            title="Interfaces"
            help={`${name} runs on these interfaces and announces their networks. If your firewall blocks by default, accept UDP port ${version === 'rip' ? 520 : 521} in the ruleset input.`}
            area={name}
            noun="interface"
            rows={interfaces}
            path={(iface) => ripPath(version, 'interface', iface)}
            columns={version === 'rip' ? [NAME, AUTHENTICATION, OPTIONS] : [NAME, OPTIONS]}
            warning={(iface) => neighborLossWarning(`${name} routers on ${iface.name}`)}
            form={(iface, onClose) => (
              <RipInterfaceForm version={version} iface={iface} interfaces={interfaces} onClose={onClose} />
            )}
          />
          <RedistributionSection
            protocol={name}
            path={ripPath(version, 'redistribute')}
            rows={rows}
            sources={RIP_REDISTRIBUTE_SOURCES[version]}
            minMetric={1}
            maxMetric={16}
            routeMaps
            needsRouteMaps
          />
          <Section title="Settings">
            <RipSettings version={version} rip={rip} />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}

const NAME: Column<RipInterface> = {
  label: 'Interface',
  render: (iface) => iface.name,
  compare: (a, b) => compareNames(a.name, b.name),
  mono: true,
}

const AUTHENTICATION: Column<RipInterface> = {
  label: 'Authentication',
  render: ({ authentication }) =>
    ({ 'plaintext-password': 'password, not encrypted', md5: 'MD5 keys' })[authentication] ?? 'none',
}

const OPTIONS: Column<RipInterface> = {
  label: 'Options',
  render: ({ splitHorizon, sendVersion, receiveVersion }) =>
    [
      splitHorizon === 'disable' && 'no split horizon',
      splitHorizon === 'poison-reverse' && 'poison reverse',
      sendVersion && `sends version ${sendVersion}`,
      receiveVersion && `receives version ${receiveVersion}`,
    ]
      .filter(Boolean)
      .join(', '),
}

const neighborColumns: Column<RipNeighbor>[] = [
  {
    label: 'Neighbor',
    render: ({ address }) => address,
    compare: (a, b) => compareNames(a.address, b.address),
    mono: true,
  },
  { label: 'Last heard', render: ({ lastHeard }) => (lastHeard === 'never' ? 'never' : `${lastHeard} ago`) },
  { label: 'Refused packets', render: ({ badPackets }) => badPackets.toLocaleString('en') },
  { label: 'Refused routes', render: ({ badRoutes }) => badRoutes.toLocaleString('en') },
]

function Neighbors({ version }: { version: RipVersion }) {
  const query = useLiveState({
    queryKey: ['rip-neighbors', version],
    queryFn: () => getRipNeighbors(version),
    select: (res) => res.neighbors,
  })
  const name = RIP_NAMES[version]

  return (
    <StatusPanel
      query={query}
      error={`Failed to load the ${name} neighbors.`}
      help={`Routers that were heard in the last minutes.${version === 'rip' ? ' If the refused packets keep rising, the password or the version is probably not the same on both sides.' : ''}`}
    >
      {(neighbors) => (
        <DataTable
          rows={neighbors}
          rowKey={({ address }) => address}
          columns={neighborColumns}
          empty={`No ${name} neighbors were heard.`}
        />
      )}
    </StatusPanel>
  )
}
