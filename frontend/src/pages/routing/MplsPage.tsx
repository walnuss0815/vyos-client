import { Alert, Anchor, Button, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CommitProblems from '../../components/CommitProblems'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import LdpSettingsForm from '../../components/mpls/LdpSettingsForm'
import LdpStartForm from '../../components/mpls/LdpStartForm'
import LdpStatus from '../../components/mpls/LdpStatus'
import SecretField from '../../components/SecretField'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useInterfaceNamesIn } from '../../hooks/useInterfaceNamesIn'
import { useIsSince } from '../../hooks/useIsSince'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  blankLdpNeighbor,
  endsNeighborSession,
  hasIgp,
  ldpInterfaceToOps,
  ldpNeighborToOps,
  ldpPasswordError,
  ldpPath,
  ldpProblems,
  mplsOnOps,
  mplsPath,
  mplsSettingsToOps,
  parseLdp,
  parseLdpInterfaces,
  parseLdpNeighbors,
  parseMpls,
  stuckTtl,
  withoutMpls,
  type LdpInterface,
  type LdpNeighborConfig,
  type MplsSettings,
} from '../../lib/mplsForm'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const ospfLink = (
  <Anchor component={Link} to="/protocols/ospf" inherit>
    OSPF
  </Anchor>
)

const isisLink = (
  <Anchor component={Link} to="/protocols/more/isis" inherit>
    IS-IS
  </Anchor>
)

export default function MplsPage() {
  // Not only MPLS: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig('protocols')
  const mpls = node(parseMpls, mplsPath())
  const ldp = node(parseLdp, ldpPath())
  const interfaces = rows(parseLdpInterfaces, ({ name }) => ldpPath('interface', name))
  const neighbors = rows(parseLdpNeighbors, ({ name }) => ldpPath('neighbor', name))
  const { problems, dropping, routed } = node(
    (protocols) => ({
      problems: ldpProblems(protocols),
      dropping: withoutMpls(protocols),
      routed: hasIgp(protocols),
    }),
    mplsPath(),
  )
  const startsLate = ldp.committed.enabled && mpls.committed.interfaces.length === 0 && mpls.interfaces.length > 0

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the MPLS configuration.">
      <Text size="sm" mb="md">
        Forwards packets by labels instead of addresses. Only for networks of providers with several routers, a home
        network doesn&apos;t need it. First switch it on for the interfaces to the other routers, then let LDP exchange
        the labels with them. Instead of LDP, {ospfLink} or {isisLink} can announce labels too, with{' '}
        <Anchor component={Link} to="/protocols/more/segment-routing" inherit>
          segment routing
        </Anchor>
        .
      </Text>
      {startsLate && (
        <Alert color="yellow" py="xs" mb="md">
          LDP has been running without MPLS on any interface. Its labels are only used after the routes are learned
          again, so restart the router after the commit.
        </Alert>
      )}
      <Section title="Interfaces">
        <Settings mpls={mpls} />
      </Section>
      <Section
        title="LDP"
        help="The Label Distribution Protocol. If your firewall blocks by default, accept TCP and UDP port 646 in the ruleset input."
      >
        <CommitProblems problems={problems} />
        <ServiceSwitch
          name="LDP"
          path={ldpPath()}
          service={ldp}
          start={(onClose) => <LdpStartForm withMpls={mpls.interfaces} onClose={onClose} />}
          warning="The labels from other routers are gone. VPNs of BGP that go over MPLS stop working."
        >
          <div>
            {!routed && (
              <Alert color="yellow" py="xs" mb="md">
                LDP only connects if the routers know the way to each other&apos;s transport addresses, and it only uses
                labels for known routes. Usually {ospfLink} or {isisLink} takes care of both, but neither runs here.
              </Alert>
            )}
            {dropping.length > 0 && (
              <Alert color="yellow" py="xs" mb="md">
                <Group justify="space-between" gap="xs">
                  <span>MPLS is off for {dropping.join(', ')}, so the router drops packets with labels there.</span>
                  <Button
                    size="compact-xs"
                    variant="default"
                    onClick={() =>
                      queueChanges(mplsOnOps(dropping, []), { kind: 'changed', text: `MPLS on ${dropping.join(', ')}` })
                    }
                  >
                    Switch on MPLS there
                  </Button>
                </Group>
              </Alert>
            )}
            {ldp.committed.enabled && <LdpStatus />}
            <EntryList
              title="LDP interfaces"
              help="LDP looks for other routers there. MPLS is switched on for new ones too."
              area="LDP"
              noun="interface"
              rows={interfaces}
              path={(name) => ldpPath('interface', name)}
              warning={({ name }) =>
                `The sessions with neighbors that are only reached over ${name} end, and the labels from them are gone.`
              }
              columns={[
                {
                  label: 'Interface',
                  render: ({ name }) => name,
                  compare: (a, b) => compareNames(a.name, b.name),
                  mono: true,
                },
                { label: 'Options', render: ({ noExtraHello }) => noExtraHello && 'no extra hello' },
              ]}
              form={(iface, onClose) => (
                <InterfaceForm iface={iface} interfaces={interfaces} withMpls={mpls.interfaces} onClose={onClose} />
              )}
            />
            <EntryList
              title="LDP neighbors"
              help="Only for neighbors that need a password or other options. LDP finds the others on its own."
              area="LDP"
              noun="neighbor"
              rows={neighbors}
              path={(name) => ldpPath('neighbor', name)}
              warning={({ hasPassword, sessionHoldtime, ttlSecurity }) =>
                hasPassword || sessionHoldtime || ttlSecurity
                  ? `This ends the session with it.${hasPassword ? ' Without its password, LDP can only connect again if the neighbor has none either.' : ''}`
                  : undefined
              }
              columns={[
                {
                  label: 'Router ID',
                  render: ({ name }) => name,
                  compare: (a, b) => compareNames(a.name, b.name),
                  mono: true,
                },
                { label: 'Password', render: ({ hasPassword }) => (hasPassword ? 'set' : 'none') },
                { label: 'Options', render: describeNeighbor },
              ]}
              form={(neighbor, onClose) => (
                <NeighborForm neighbor={neighbor} neighbors={neighbors} onClose={onClose} />
              )}
            />
            <Section title="LDP settings">
              <LdpSettingsForm ldp={ldp} />
            </Section>
          </div>
        </ServiceSwitch>
      </Section>
    </LoadState>
  )
}

const describeNeighbor = ({ sessionHoldtime, ttlSecurity }: LdpNeighborConfig) =>
  [
    sessionHoldtime && `lost after ${sessionHoldtime} s`,
    ttlSecurity && (ttlSecurity === 'disable' ? 'any distance' : `at most ${ttlSecurity} hops away`),
  ]
    .filter(Boolean)
    .join(', ')

function Settings({ mpls }: { mpls: QueuedNode<MplsSettings> }) {
  const interfaceNames = useInterfaceNames()
  return (
    <SettingsForm<MplsSettings> target="MPLS" saved={mpls} committed={mpls.committed} toOps={mplsSettingsToOps}>
      {({ values, update, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        const stuck = stuckTtl(mpls.committed, values)
        const removed = mpls.committed.interfaces.filter((name) => !values.interfaces.includes(name))
        return (
          <Stack gap="xs">
            <ListField
              label="Accept packets with labels on"
              placeholder="none"
              suggestions={interfaceNames}
              {...field('interfaces')}
              hint="The interfaces to the other routers of the MPLS network. Don't add those to customers or the internet: others could send packets with labels of their choice."
            />
            {removed.length > 0 && (
              <Alert color="yellow" py="xs">
                The router then drops packets with labels on {removed.join(', ')}. Not only LDP needs them, but also segment
                routing of OSPF and IS-IS, and VPNs of BGP that go over MPLS.
              </Alert>
            )}
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="TTL of new labels"
                inputMode="numeric"
                placeholder="255"
                {...field('maximumTtl')}
                error={numberError(values.maximumTtl, 1, 255)}
                hint="How many routers a packet can pass, if it isn't taken from the packet itself."
              />
            </SimpleGrid>
            <CheckField
              label="Hide the MPLS network in traceroute"
              {...field('hideHops')}
              hint="Doesn't copy the TTL of a packet to its label, so the whole network counts as one router."
            />
            {stuck && (
              <Alert color="yellow" py="xs">
                {stuck === 'maximumTtl'
                  ? `VyOS keeps ${mpls.committed.maximumTtl} as TTL until the network isn't hidden anymore either. Enter 255 for the default.`
                  : 'VyOS keeps hiding the network until the TTL of new labels is empty too.'}
              </Alert>
            )}
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

interface InterfaceFormProps {
  iface?: LdpInterface
  interfaces: Queued<LdpInterface>[]
  withMpls: string[]
  onClose: () => void
}

function InterfaceForm({ iface, interfaces, withMpls, onClose }: InterfaceFormProps) {
  const { names } = useInterfaceNamesIn('')
  return (
    <EntryDrawer
      noun="interface"
      area="LDP"
      entry={iface}
      blank={{ name: '', noExtraHello: false }}
      rows={interfaces}
      toOps={(before, after) => ldpInterfaceToOps(before, after, withMpls)}
      nameLabel="Interface"
      namePlaceholder="eth1"
      nameHint="Not one in a VRF: LDP of VyOS only runs outside of them."
      nameSuggestions={names}
      onClose={onClose}
    >
      {(form) => (
        <CheckField
          label="No extra hello when a session starts"
          {...fieldOf(form)('noExtraHello')}
          hint="Normally the router answers a new neighbor at once, so that they connect faster."
        />
      )}
    </EntryDrawer>
  )
}

interface NeighborFormProps {
  neighbor?: LdpNeighborConfig
  neighbors: Queued<LdpNeighborConfig>[]
  onClose: () => void
}

function NeighborForm({ neighbor, neighbors, onClose }: NeighborFormProps) {
  // Before, VyOS rejected the commit with it.
  const canDisableTtl = useIsSince(2026, 11)
  return (
    <EntryDrawer
      noun="neighbor"
      area="LDP"
      entry={neighbor}
      blank={blankLdpNeighbor()}
      rows={neighbors}
      toOps={ldpNeighborToOps}
      nameLabel="Router ID"
      namePlaceholder="10.255.0.2"
      nameHint="The router ID that the neighbor has for LDP."
      checkName={(name) => ipAddressError(name, 'IPv4')}
      onClose={onClose}
    >
      {(form) => {
        const { values } = form
        const field = fieldOf(form)
        const ttl = values.ttlSecurity.trim()
        return (
          <>
            <SecretField
              label="Password"
              {...field('password')}
              isSet={!!neighbor?.hasPassword}
              path={ldpPath('neighbor', values.name.trim(), 'password')}
              error={ldpPasswordError(values.password)}
              hint="The same on both routers. It protects the session against others in the network (TCP MD5)."
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Lost after (seconds)"
                inputMode="numeric"
                placeholder="as in the settings"
                {...field('sessionHoldtime')}
                error={numberError(values.sessionHoldtime, 15, 65535)}
                hint="Without a message for this long. The lower value of both routers counts."
              />
              <SuggestField
                label="Hops, at most"
                placeholder="1"
                suggestions={canDisableTtl ? ['disable'] : []}
                {...field('ttlSecurity')}
                error={
                  ttl !== 'disable' && numberError(ttl, 1, 254) && 'Enter a number from 1 to 254, or disable.'
                }
                hint={`Refuses packets from farther away (TTL security).${canDisableTtl ? ' disable accepts any distance.' : ''}`}
              />
            </SimpleGrid>
            {endsNeighborSession(neighbor, values) && (
              <Alert color="yellow" py="xs">
                The commit ends a session with this neighbor. The labels from it are missing until it is connected again.
              </Alert>
            )}
          </>
        )
      }}
    </EntryDrawer>
  )
}
