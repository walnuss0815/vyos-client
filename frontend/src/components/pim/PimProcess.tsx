import { Alert, Anchor, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { igmpProxyConflict } from '../../lib/igmpProxyForm'
import { multicastRoutePath, parseMulticastRoutes } from '../../lib/multicastRouteForm'
import { keptEntries } from '../../lib/formFields'
import { parsePim, parsePimInterfaces, PIM, pimPath, type PimInterface, type PimVersion } from '../../lib/pimForm'
import { compareNames } from '../../lib/sortable'
import { getPimStatus } from '../../lib/vyosApi'
import CommitProblems from '../CommitProblems'
import type { Column } from '../DataTable'
import EntryList from '../EntryList'
import LoadState from '../LoadState'
import MulticastFirewallNote from '../routing/MulticastFirewallNote'
import Section from '../Section'
import ServiceSwitch from '../ServiceSwitch'
import MulticastRoutes from './MulticastRoutes'
import PimInterfaceForm from './PimInterfaceForm'
import PimSettings from './PimSettings'
import PimStatus from './PimStatus'

/** The page of PIM for IPv4 or IPv6. */
export default function PimProcess({ version }: { version: PimVersion }) {
  // Not only PIM: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig('protocols')
  const { name, ipv6, membership, sourceSpecific } = PIM[version]

  const pim = node((protocols) => parsePim(protocols, version), pimPath(version))
  const interfaces = rows(
    (protocols) => parsePimInterfaces(protocols, version),
    (iface) => pimPath(version, 'interface', iface.name),
  )
  const { conflict } = node((protocols) => ({ conflict: igmpProxyConflict(protocols) }), ['protocols'])
  // Also those that are queued for deletion: their button can bring them back.
  const hasRoutes = rows(parseMulticastRoutes, ({ name }) => multicastRoutePath(name)).length > 0
  const status = useLiveState({
    queryKey: ['pim-status', version],
    queryFn: () => getPimStatus(version),
    enabled: pim.committed.enabled,
  })

  const problems = [
    ...(ipv6 ? [] : conflict),
    ...(!ipv6 && pim.enabled && keptEntries(interfaces).length === 0
      ? ['PIM needs an interface. Add one, or remove PIM.']
      : []),
  ]
  const needsRendezvousPoint =
    pim.enabled &&
    pim.rendezvousPoints.length === 0 &&
    !pim.ssmList &&
    // Another router can announce one.
    (!pim.committed.enabled || status.data?.rendezvousPoints.length === 0)

  return (
    <LoadState loaded={loaded} isError={isError} error={`Failed to load the ${name} configuration.`}>
      <Text size="sm" mb="md">
        Carries IPv{ipv6 ? 6 : 4} multicast, such as a video that many devices watch at once, between several networks of
        your own with several routers.{' '}
        {ipv6 ? (
          <>
            IPv4 has{' '}
            <Anchor component={Link} to="/protocols/pim" inherit>
              a page of its own
            </Anchor>
            .
          </>
        ) : (
          <>
            For the TV channels of your provider (IPTV), use the{' '}
            <Anchor component={Link} to="/protocols/igmp-proxy" inherit>
              IGMP proxy
            </Anchor>{' '}
            instead: VyOS runs only one of them.
          </>
        )}
      </Text>
      <CommitProblems problems={problems} />
      <ServiceSwitch
        name={name}
        path={pimPath(version)}
        service={pim}
        start={(onClose) => (
          <PimInterfaceForm
            version={version}
            interfaces={interfaces}
            notice={
              <MulticastFirewallNote ipv6={ipv6} protocols={`the protocols pim and ${ipv6 ? 'ipv6-icmp' : 'igmp'}`}>
                from the networks with routers or devices to the router, and from the senders to the devices
              </MulticastFirewallNote>
            }
            onClose={onClose}
          />
        )}
      >
        <div>
          {needsRendezvousPoint && (
            <Alert color="yellow" py="xs" mb="md">
              There is no rendezvous point, the router at which senders and receivers of a group find each other. Without
              one, devices only receive multicast if they ask for a certain sender, in {sourceSpecific}. For all other groups,
              add one under Settings, the same on every router.
            </Alert>
          )}
          {pim.committed.enabled && <PimStatus version={version} query={status} />}
          <EntryList
            title="Interfaces"
            help="Add the networks with senders, those with devices that receive, and those that lead to other routers."
            area={name}
            noun="interface"
            rows={interfaces}
            path={(iface) => pimPath(version, 'interface', iface)}
            columns={[
              NAME,
              {
                label: 'Devices',
                render: (iface) =>
                  iface.membership
                    ? `can ask for groups${iface.membershipVersion ? ` (${membership}v${iface.membershipVersion})` : ''}`
                    : 'none',
              },
              { label: 'Options', render: describeOptions },
            ]}
            form={(iface, onClose) => (
              <PimInterfaceForm version={version} iface={iface} interfaces={interfaces} onClose={onClose} />
            )}
          />
          <Section
            title="Settings"
            help="At the rendezvous point, the senders and the receivers of a group find each other. Enter the same one on all routers: the address of one of them that all others can reach."
          >
            <PimSettings version={version} pim={pim} />
          </Section>
        </div>
      </ServiceSwitch>
      {!ipv6 && (pim.enabled || hasRoutes) && (
        <div className={pim.enabled ? undefined : 'mt-6'}>
          <MulticastRoutes />
        </div>
      )}
    </LoadState>
  )
}

const NAME: Column<PimInterface> = {
  label: 'Interface',
  render: (iface) => iface.name,
  compare: (a, b) => compareNames(a.name, b.name),
  mono: true,
}

const describeOptions = ({ passive, joins, bfd, priority }: PimInterface) =>
  [
    passive && 'no other routers',
    priority && `priority ${priority}`,
    joins.length > 0 && `always receives ${joins.map(({ group }) => group).join(', ')}`,
    bfd && 'BFD',
  ]
    .filter(Boolean)
    .join(', ')
