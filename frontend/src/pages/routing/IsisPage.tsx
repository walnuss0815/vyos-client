import { Badge, Text } from '@mantine/core'
import CommitProblems from '../../components/CommitProblems'
import EntryList from '../../components/EntryList'
import IsisInterfaceForm from '../../components/isis/IsisInterfaceForm'
import { ISIS_INTERFACE_COLUMNS } from '../../components/isis/interfaceColumns'
import IsisNeighbors from '../../components/isis/IsisNeighbors'
import IsisSettings from '../../components/isis/IsisSettings'
import IsisStartForm from '../../components/isis/IsisStartForm'
import LoadState from '../../components/LoadState'
import RedistributionSection from '../../components/routing/RedistributionSection'
import VrfScope from '../../components/routing/VrfScope'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import { useIsisProblems } from '../../hooks/useIsisProblems'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { ISIS_LEVEL_NAMES, ISIS_LEVELS, isisLossWarning, isisPath, parseIsisInterfaces } from '../../lib/isisForm'
import { parseIsis } from '../../lib/isisSettingsForm'

const SOURCES = {
  ipv4: ['babel', 'bgp', 'connected', 'kernel', 'nhrp', 'ospf', 'rip', 'static'],
  ipv6: ['babel', 'bgp', 'connected', 'kernel', 'ospf6', 'ripng', 'static'],
}

export default function IsisPage() {
  return (
    <>
      <Text size="sm" mb="md">
        Finds the best ways through the network of a provider or a large company, for IPv4 and IPv6 at once. A home network
        doesn&apos;t need it: OSPF does the same and is easier to set up.
      </Text>
      <VrfScope>{(base, vrf) => <IsisOf base={base} vrf={vrf} />}</VrfScope>
    </>
  )
}

function IsisOf({ base, vrf }: { base: string[]; vrf: string }) {
  // Not only IS-IS: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig(base.join(' '))
  const name = vrf ? `IS-IS in VRF ${vrf}` : 'IS-IS'
  const interfacePath = (iface: string) => isisPath(base, 'interface', iface)

  const settings = node(parseIsis, isisPath(base))
  const interfaces = rows((protocols) => parseIsisInterfaces(child(protocols, 'isis')), (iface) => interfacePath(iface.name))
  const { problems, levels } = useIsisProblems(base, settings, interfaces)

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the IS-IS configuration.">
      {settings.enabled && <CommitProblems problems={problems} />}
      <ServiceSwitch
        name={name}
        path={isisPath(base)}
        service={settings}
        start={(onClose) => (
          <IsisStartForm
            target={name}
            base={base}
            vrf={vrf}
            toOps={(start) => [
              { op: 'set', path: isisPath(base, 'net'), value: start.net.trim() },
              { op: 'set', path: interfacePath(start.interface.trim()) },
            ]}
            onClose={onClose}
          />
        )}
        warning={
          isisLossWarning('other IS-IS routers') +
          (vrf
            ? ' In a VRF, VyOS only stops IS-IS with the next commit that sets a route or a routing protocol: until then, it keeps its neighbors.'
            : '')
        }
      >
        <div>
          {settings.committed.enabled && <IsisNeighbors protocol="isis" name="IS-IS" vrf={vrf} />}
          <EntryList
            title="Interfaces"
            help="IS-IS runs on these interfaces and announces their networks. It speaks directly over Ethernet, not over IP, so it needs no rule in the firewall."
            area={name}
            noun="interface"
            rows={interfaces}
            path={interfacePath}
            columns={ISIS_INTERFACE_COLUMNS.isis}
            badges={({ passive }) => passive && <Badge color="gray">Passive</Badge>}
            warning={(iface) => (iface.passive ? undefined : isisLossWarning(`IS-IS routers on ${iface.name}`))}
            form={(iface, onClose) => (
              <IsisInterfaceForm
                protocol="isis"
                area={name}
                vrf={vrf}
                path={interfacePath}
                iface={iface}
                interfaces={interfaces}
                onClose={onClose}
              />
            )}
          />
          {(['ipv4', 'ipv6'] as const).map((family) => {
            const label = family === 'ipv4' ? 'IPv4' : 'IPv6'
            return (
              <RedistributionSection
                key={family}
                title={`${label} redistribution`}
                protocol={`${name}, ${label}`}
                root={base}
                path={isisPath(base, 'redistribute', family)}
                rows={rows}
                sources={SOURCES[family]}
                maxMetric={16777215}
                levels={levels}
              />
            )
          })}
          <Section
            title="Settings"
            help={`${ISIS_LEVELS.map((level) => ISIS_LEVEL_NAMES[level]).join(' is for routes within an area, and ')} for those between areas.`}
          >
            <IsisSettings base={base} vrf={vrf} name={name} settings={settings} />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}
