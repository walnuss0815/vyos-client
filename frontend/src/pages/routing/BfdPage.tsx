import { SimpleGrid, Stack, Text } from '@mantine/core'
import { AreaHelp } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import InterfaceField from '../../components/InterfaceField'
import LoadState from '../../components/LoadState'
import CheckField from '../../components/CheckField'
import OptionalFieldset from '../../components/OptionalFieldset'
import NeighborBadge from '../../components/routing/NeighborBadge'
import StatusPanel from '../../components/StatusPanel'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useLiveState } from '../../hooks/useLiveState'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useBfdProfileUses } from '../../hooks/useBfdProfileUses'
import { useVrfChoices } from '../../hooks/useVrfNames'
import {
  BFD_DEFAULTS,
  bfdDetectionTime,
  bfdPath,
  bfdPeerErrors,
  bfdPeerToOps,
  bfdProfileToOps,
  BLANK_BFD_PEER,
  BLANK_BFD_PROFILE,
  parseBfdPeers,
  parseBfdProfiles,
  type BfdOptions,
  type BfdPeer,
  type BfdProfile,
} from '../../lib/bfdForm'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, type FormState } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { getBfdSessions, type BfdSession } from '../../lib/vyosApi'

const milliseconds = (time?: number) => (time ? `${time} ms` : '')

export default function BfdPage() {
  const { rows, loaded, isError } = useQueuedConfig('protocols')
  const uses = useBfdProfileUses()

  const profiles = rows(parseBfdProfiles, ({ name }) => bfdPath('profile', name))
  const peers = rows(parseBfdPeers, ({ name }) => bfdPath('peer', name))
  const profileOf = (name: string) => keptEntries(profiles).find((profile) => profile.name === name)

  return (
    <>
      <AreaHelp text="Notices within a second that a neighbor is gone. Static routes, BGP and OSPF can use it, and the neighbor needs BFD too." />
      <Sessions />
      <LoadState loaded={loaded} isError={isError} error="Failed to load the BFD configuration.">
        <EntryList
          title="Profiles"
          help="Settings that routes and neighbors can choose. Without a profile, they use the default ones."
          area="BFD"
          noun="profile"
          rows={profiles}
          path={(name) => bfdPath('profile', name)}
          columns={[
            nameColumn('Name'),
            { label: 'Loss noticed after', render: (profile) => milliseconds(bfdDetectionTime(profile)) },
            { label: 'Options', render: describeOptions },
          ]}
          isDisabled={({ shutdown }) => shutdown}
          disableOption="shutdown"
          warning={({ name }) => uses.warning(name, 'delete')}
          disableWarning={({ name }) => uses.warning(name, 'shut down')}
          loading={uses.loading}
          form={(profile, onClose) => (
            <ProfileForm
              profile={profile}
              profiles={profiles}
              shutDownWarning={(name) => uses.warning(name, 'shut down')}
              onClose={onClose}
            />
          )}
        />
        <EntryList
          title="Peers"
          help="Neighbors to watch without a route or a routing protocol, such as for the other side of a static route on another router. Routes, BGP, OSPF and IS-IS start their own sessions and need no peer here."
          area="BFD"
          noun="peer"
          rows={peers}
          path={(name) => bfdPath('peer', name)}
          columns={[
            nameColumn('Address'),
            { label: 'Profile', render: ({ profile }) => profile || 'none', mono: true },
            { label: 'VRF', render: ({ vrf }) => vrf || 'default' },
            {
              label: 'Loss noticed after',
              render: (peer) => milliseconds(bfdDetectionTime(peer, profileOf(peer.profile))),
            },
            { label: 'Options', render: describeOptions },
          ]}
          isDisabled={({ shutdown }) => shutdown}
          disableOption="shutdown"
          form={(peer, onClose) => <PeerForm peer={peer} peers={peers} profiles={profiles} onClose={onClose} />}
        />
      </LoadState>
    </>
  )
}

const nameColumn = (label: string) => ({
  label,
  render: ({ name }: { name: string }) => name,
  compare: (a: { name: string }, b: { name: string }) => compareNames(a.name, b.name),
  mono: true,
})

const describeOptions = (options: BfdOptions & Partial<BfdPeer>) =>
  [
    options.multihop && 'over other routers',
    options.sourceInterface && `on ${options.sourceInterface}`,
    options.sourceAddress && `from ${options.sourceAddress}`,
    options.passive && 'passive',
    options.echoMode && 'echo mode',
    options.minimumTtl && `TTL at least ${options.minimumTtl}`,
  ]
    .filter(Boolean)
    .join(', ')

const DETECTION_COLUMN: Column<BfdSession> = {
  label: 'Loss noticed after',
  render: ({ detectionTime }) => milliseconds(detectionTime),
}

const sessionColumns: Column<BfdSession>[] = [
  {
    label: 'Neighbor',
    render: ({ peer }) => <span className="whitespace-nowrap">{peer}</span>,
    compare: (a, b) => compareNames(a.peer, b.peer),
    mono: true,
  },
  { label: 'State', render: (session) => <SessionState session={session} /> },
  DETECTION_COLUMN,
  {
    label: 'Place',
    render: ({ vrf, interface: iface }) => [vrf && `VRF ${vrf}`, iface].filter(Boolean).join(', '),
  },
  {
    label: 'Started by',
    render: ({ configured }) => (configured ? 'peer below' : 'route or protocol'),
  },
]

const STATES: Record<string, { label: string; color: string }> = {
  up: { label: 'Up', color: 'green' },
  init: { label: 'Connecting', color: 'yellow' },
  down: { label: 'Down', color: 'red' },
  shutdown: { label: 'Disabled', color: 'gray' },
}

/** The most common reason, in plain words. */
const REASONS: Record<string, string> = { 'control detection time expired': 'the neighbor stopped answering' }

function SessionState({ session: { state, stateFor, reason } }: { session: BfdSession }) {
  const { label, color } = STATES[state] ?? { label: 'Unknown', color: 'gray' }
  const details = [stateFor && `for ${stateFor}`, reason && (REASONS[reason] ?? reason)].filter(Boolean).join(', ')
  return <NeighborBadge label={label} color={color} details={details} />
}

function Sessions() {
  const query = useLiveState({ queryKey: ['bfd-sessions'], queryFn: getBfdSessions, select: (res) => res.sessions })
  return (
    <StatusPanel query={query} error="Failed to load the BFD sessions.">
      {(sessions) => (
        <DataTable
          rows={sessions}
          rowKey={(session) => String(sessions.indexOf(session))}
          // VyOS 2025.11 doesn't tell it.
          columns={sessionColumns.filter(
            (column) => column !== DETECTION_COLUMN || sessions.some(({ detectionTime }) => detectionTime),
          )}
          empty="No BFD sessions found."
        />
      )}
    </StatusPanel>
  )
}

interface ProfileFormProps {
  profile?: BfdProfile
  profiles: Queued<BfdProfile>[]
  /** What shutting it down costs, if the rest of the configuration uses it. */
  shutDownWarning: (name: string) => string | undefined
  onClose: () => void
}

function ProfileForm({ profile, profiles, shutDownWarning, onClose }: ProfileFormProps) {
  return (
    <EntryDrawer
      noun="profile"
      area="BFD"
      entry={profile}
      blank={BLANK_BFD_PROFILE}
      rows={profiles}
      toOps={bfdProfileToOps}
      namePlaceholder="fast"
      danger
      warning={({ shutdown }) => (profile && !profile.shutdown && shutdown ? shutDownWarning(profile.name) : undefined)}
      checkName={(name) =>
        /^[-_a-zA-Z0-9]{1,32}$/.test(name) ? undefined : 'Use up to 32 letters, digits, - and _.'
      }
      onClose={onClose}
    >
      {(form) => (
        <>
          <Timers {...form} />
          <RareOptions {...form} minimumTtl />
        </>
      )}
    </EntryDrawer>
  )
}

interface PeerFormProps {
  peer?: BfdPeer
  peers: Queued<BfdPeer>[]
  profiles: Queued<BfdProfile>[]
  onClose: () => void
}

function PeerForm({ peer, peers, profiles, onClose }: PeerFormProps) {
  const vrfs = useVrfChoices()
  const ownAddresses = useOwnAddresses()
  const names = keptEntries(profiles).map(({ name }) => name)

  return (
    <EntryDrawer
      noun="peer"
      area="BFD"
      entry={peer}
      blank={BLANK_BFD_PEER}
      rows={peers}
      toOps={bfdPeerToOps}
      nameLabel="Address"
      namePlaceholder="192.0.2.2"
      nameHint="Of the neighbor to watch."
      checkName={(name) => ipAddressError(name)}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        const errors = bfdPeerErrors(values, { profiles: names, vrfs, submitted })
        const ipv6 = values.name.includes(':')
        return (
          <>
            <SuggestField
              label="Profile"
              placeholder="none"
              suggestions={names}
              {...field('profile')}
              error={errors.profile}
              hint="Timers that are set here count more than those of the profile, except for the normal values (300 ms and 3 packets): with those, the profile decides."
            />
            <CheckField
              label="Other routers are in between"
              {...field('multihop')}
              hint="For a neighbor that is not in a network of this router (multi-hop)."
              error={errors.multihop}
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SuggestField
                label="Own address"
                required={errors.needsAddress}
                placeholder="automatic"
                suggestions={ownAddresses.filter((address) => address.includes(':') === ipv6)}
                {...field('sourceAddress')}
                error={errors.sourceAddress}
                hint="The address of this router that the neighbor expects BFD from."
              />
              {!values.multihop && (
                <InterfaceField
                  label="On interface"
                  required={errors.needsInterface}
                  placeholder="any"
                  {...field('sourceInterface')}
                  error={errors.sourceInterface}
                />
              )}
              <VrfField {...field('vrf')} error={errors.vrf} />
            </SimpleGrid>
            <Timers {...form} profile={profiles.find(({ name }) => name === values.profile.trim())} />
            <RareOptions {...form} minimumTtl={values.multihop} echo={!values.multihop} />
          </>
        )
      }}
    </EntryDrawer>
  )
}

type OptionsForm<V extends BfdOptions> = Pick<FormState<V>, 'values' | 'update'>

function Timers<V extends BfdOptions>({ profile, ...form }: OptionsForm<V> & { profile?: BfdOptions }) {
  const field = fieldOf<BfdOptions>(form as unknown as OptionsForm<BfdOptions>)
  const time = bfdDetectionTime(form.values, profile)
  const timer = (key: keyof typeof BFD_DEFAULTS, from: number, to: number) => ({
    inputMode: 'numeric' as const,
    placeholder: profile?.[key] || BFD_DEFAULTS[key],
    ...field(key),
    error: numberError(form.values[key], from, to),
  })

  return (
    <Stack gap={4}>
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <TextField
          label="Send every (ms)"
          {...timer('transmit', 10, 60000)}
          hint="The slower side decides how often both send. Very short times can report a loss on a busy router that isn't one."
        />
        <TextField label="Receive every (ms)" {...timer('receive', 10, 60000)} />
        <TextField label="Lost packets" {...timer('multiplier', 2, 255)} hint="How many in a row may be missing." />
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        {time
          ? `With the same times on the neighbor, a loss is noticed after ${time} ms.`
          : 'Enter whole numbers.'}
      </Text>
    </Stack>
  )
}

interface RareOptionsProps<V extends BfdOptions> extends OptionsForm<V> {
  /** VyOS only accepts it for neighbors behind other routers. */
  minimumTtl: boolean
  /** VyOS only accepts it for direct neighbors. */
  echo?: boolean
}

function RareOptions<V extends BfdOptions>({ minimumTtl, echo = true, ...form }: RareOptionsProps<V>) {
  const { values } = form
  const field = fieldOf<BfdOptions>(form as unknown as OptionsForm<BfdOptions>)
  const empty =
    !values.passive && !values.echoMode && !values.echoInterval && !values.minimumTtl && !values.shutdown

  return (
    <OptionalFieldset legend="More options" empty={empty}>
      <Stack gap="xs">
        <CheckField
          label="Wait for the neighbor to start"
          {...field('passive')}
          hint="Passive: sends nothing until the neighbor does. One side has to start."
        />
        {echo && (
          <CheckField
            label="Echo mode"
            {...field('echoMode')}
            hint="The neighbor sends test packets straight back, which costs it less work. Both sides have to support it."
          />
        )}
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          {echo && (
            <TextField
              label="Echo packets every (ms)"
              inputMode="numeric"
              placeholder="50"
              {...field('echoInterval')}
              error={numberError(values.echoInterval, 10, 60000)}
            />
          )}
          {minimumTtl && (
            <TextField
              label="Lowest TTL"
              inputMode="numeric"
              placeholder="254"
              {...field('minimumTtl')}
              error={numberError(values.minimumTtl, 1, 254)}
              hint="Ignores packets that have passed more routers than this allows: 254 allows one. Only for neighbors behind other routers."
            />
          )}
        </SimpleGrid>
        <CheckField label="Disabled" {...field('shutdown')} hint="Keeps the settings, but watches nothing." />
      </Stack>
    </OptionalFieldset>
  )
}
