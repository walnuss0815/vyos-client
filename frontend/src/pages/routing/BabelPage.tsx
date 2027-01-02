import { SimpleGrid, Stack, Text } from '@mantine/core'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import NeighborBadge from '../../components/routing/NeighborBadge'
import RedistributionSection from '../../components/routing/RedistributionSection'
import RouteFilterFields from '../../components/routing/RouteFilterFields'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import StatusPanel from '../../components/StatusPanel'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import {
  BABEL_REDISTRIBUTE_SOURCES,
  babelInterfaceToOps,
  babelPath,
  babelSettingsToOps,
  blankBabelInterface,
  parseBabel,
  parseBabelInterfaces,
  type Babel,
  type BabelInterface,
  type BabelSettings,
} from '../../lib/babelForm'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import { neighborLossWarning } from '../../lib/routingNeighborState'
import { compareNames } from '../../lib/sortable'
import { getBabelNeighbors, type BabelNeighbor } from '../../lib/vyosApi'

export default function BabelPage() {
  // Not only Babel: VyOS answers for an empty node as if there was none.
  const { rows, node, loaded, isError } = useQueuedConfig('protocols')
  const babel = node(parseBabel, babelPath())
  const interfaces = rows(parseBabelInterfaces, ({ name }) => babelPath('interface', name))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the Babel configuration.">
      <Text size="sm" mb="md">
        Finds the best way through networks with wireless or changing links, such as a mesh of several routers, for IPv4
        and IPv6 at once. A home network rarely needs it.
      </Text>
      <ServiceSwitch
        name="Babel"
        path={babelPath()}
        service={babel}
        warning={neighborLossWarning('other Babel routers')}
      >
        <div>
          {babel.committed.enabled && <Neighbors />}
          <EntryList
            title="Interfaces"
            help="Babel runs on these interfaces. It announces only what is under Redistribution, such as connected for the own networks. If your firewall blocks by default, accept UDP port 6696 over IPv6 in the ruleset input."
            area="Babel"
            noun="interface"
            rows={interfaces}
            path={(name) => babelPath('interface', name)}
            columns={[
              {
                label: 'Interface',
                render: ({ name }) => name,
                compare: (a, b) => compareNames(a.name, b.name),
                mono: true,
              },
              { label: 'Type', render: ({ type }) => type || 'automatic' },
              { label: 'Options', render: describeOptions },
            ]}
            warning={(iface) => neighborLossWarning(`Babel routers on ${iface.name}`)}
            form={(iface, onClose) => <InterfaceForm iface={iface} interfaces={interfaces} onClose={onClose} />}
          />
          {(['ipv4', 'ipv6'] as const).map((family) => {
            const label = family === 'ipv4' ? 'IPv4' : 'IPv6'
            return (
              <RedistributionSection
                key={family}
                title={`${label} redistribution`}
                protocol={`Babel, ${label}`}
                path={babelPath('redistribute', family)}
                rows={rows}
                sources={BABEL_REDISTRIBUTE_SOURCES[family]}
                sourceHints={{
                  static: 'Also announces the default route, if it is a static route or comes from DHCP. Filters can prevent that.',
                }}
              />
            )
          })}
          <Section title="Settings">
            <Settings babel={babel} />
          </Section>
        </div>
      </ServiceSwitch>
    </LoadState>
  )
}

const describeOptions = ({ cost, channel, timestamps, splitHorizon }: BabelInterface) =>
  [
    cost && `cost ${cost}`,
    channel && `channel ${channel}`,
    timestamps && 'measures the delay',
    ['enable', 'disable'].includes(splitHorizon) && `split horizon ${splitHorizon === 'enable' ? 'on' : 'off'}`,
  ]
    .filter(Boolean)
    .join(', ')

const STATES: Record<BabelNeighbor['state'], { label: string; color: string; details?: string }> = {
  connected: { label: 'Connected', color: 'green' },
  oneWay: { label: 'One way', color: 'yellow', details: "it doesn't hear this router" },
  lost: { label: 'Lost', color: 'red', details: 'no longer heard' },
}

const neighborColumns: Column<BabelNeighbor>[] = [
  {
    label: 'Neighbor',
    render: ({ address }) => address,
    compare: (a, b) => compareNames(a.address, b.address),
    mono: true,
  },
  { label: 'Interface', render: (neighbor) => neighbor.interface, mono: true },
  { label: 'State', render: ({ state }) => <NeighborBadge {...STATES[state]} /> },
  { label: 'Cost', render: ({ state, cost }) => (state === 'connected' ? cost : '') },
  { label: 'Delay', render: ({ rtt }) => (rtt ? `${rtt} ms` : 'not measured') },
]

function Neighbors() {
  const query = useLiveState({
    queryKey: ['babel-neighbors'],
    queryFn: getBabelNeighbors,
    select: (res) => res.neighbors,
  })
  return (
    <StatusPanel
      query={query}
      error="Failed to load the Babel neighbors."
      help="If an interface was removed from Babel and added again, IPv4 routes can be missing, although the neighbor is connected. Then restart the router, or remove the IPv4 address of the interface and add it again."
    >
      {(neighbors) => (
        <DataTable
          rows={neighbors}
          rowKey={(neighbor) => `${neighbor.interface} ${neighbor.address}`}
          columns={neighborColumns}
          empty="No Babel neighbors found."
        />
      )}
    </StatusPanel>
  )
}

interface InterfaceFormProps {
  iface?: BabelInterface
  interfaces: Queued<BabelInterface>[]
  onClose: () => void
}

function InterfaceForm({ iface, interfaces, onClose }: InterfaceFormProps) {
  const interfaceNames = useInterfaceNames()
  return (
    <EntryDrawer
      noun="interface"
      area="Babel"
      entry={iface}
      blank={blankBabelInterface()}
      rows={interfaces}
      toOps={babelInterfaceToOps}
      nameLabel="Interface"
      namePlaceholder="wlan0"
      nameHint="Not one in a VRF: Babel of VyOS only runs outside of them."
      nameSuggestions={interfaceNames}
      onClose={onClose}
    >
      {(form) => {
        const { values } = form
        const field = fieldOf(form)
        const number = (key: 'cost' | 'helloInterval' | 'updateInterval' | 'rttMin' | 'rttMax' | 'rttPenalty' | 'rttDecay', from: number, to: number) => ({
          inputMode: 'numeric' as const,
          ...field(key),
          error: numberError(values[key], from, to),
        })
        return (
          <>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Type"
                options={['wired', 'wireless']}
                empty="Automatic (as wireless)"
                {...field('type')}
                hint="Choose wired for a cable: then two lost packets mean that the link is gone. On wireless links, some loss is normal and only raises the cost. VyOS doesn't detect the type itself."
              />
              <TextField
                label="Cost"
                placeholder={values.type === 'wired' ? '96' : '256'}
                {...number('cost', 1, 65534)}
                hint="Of receiving over this link. Babel uses the way with the lowest total cost."
              />
            </SimpleGrid>
            <OptionalFieldset
              legend="Times and split horizon"
              empty={!values.helloInterval && !values.updateInterval && !values.splitHorizon}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Hello every (ms)"
                  placeholder="4000"
                  {...number('helloInterval', 20, 655340)}
                  hint="How often it shows that it is there. A shorter time notices losses faster."
                />
                <TextField
                  label="Announce every (ms)"
                  placeholder="20000"
                  {...number('updateInterval', 20, 655340)}
                  hint="Changes are announced at once anyway."
                />
                <SelectField
                  label="Split horizon"
                  options={['enable', 'disable']}
                  labels={{ enable: 'On', disable: 'Off' }}
                  empty="Automatic"
                  {...field('splitHorizon')}
                  hint="Doesn't announce a route back to where it came from. Automatic is on for wired and off for wireless links, where not all routers hear each other."
                />
              </SimpleGrid>
            </OptionalFieldset>
            <OptionalFieldset
              legend="Delay"
              empty={!values.timestamps && !values.rttMin && !values.rttMax && !values.rttPenalty && !values.rttDecay}
            >
              <Stack gap="xs">
                <CheckField
                  label="Measure the delay"
                  {...field('timestamps')}
                  hint="For tunnels over the internet: slow ways then cost more. Both sides need it."
                />
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="No extra cost up to (ms)"
                    placeholder="10"
                    {...number('rttMin', 1, 65535)}
                  />
                  <TextField label="Full extra cost from (ms)" placeholder="120" {...number('rttMax', 1, 65535)} />
                  <TextField
                    label="Highest extra cost"
                    placeholder="150"
                    {...number('rttPenalty', 0, 65535)}
                    hint="With 0, the delay doesn't change the cost."
                  />
                  <TextField
                    label="Weight of a new value"
                    placeholder="42"
                    {...number('rttDecay', 1, 256)}
                    hint="Of 256. With a higher weight, the average follows changes faster."
                  />
                </SimpleGrid>
              </Stack>
            </OptionalFieldset>
            <OptionalFieldset legend="Radio channel" empty={!values.channel}>
              <SuggestField
                label="Channel"
                placeholder="automatic"
                suggestions={['interfering', 'non-interfering']}
                {...field('channel')}
                error={
                  !['interfering', 'non-interfering'].includes(values.channel.trim()) &&
                  numberError(values.channel, 1, 254) &&
                  'Enter a number from 1 to 254, interfering or non-interfering.'
                }
                hint="Only used with diversity in the settings. Links with the same number disturb each other, interfering ones disturb all, and non-interfering ones none."
              />
            </OptionalFieldset>
          </>
        )
      }}
    </EntryDrawer>
  )
}

function Settings({ babel }: { babel: QueuedNode<Babel> }) {
  return (
    <SettingsForm<BabelSettings> target="Babel" saved={babel} committed={babel.committed} toOps={babelSettingsToOps} long>
      {({ values, update, submitted, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        return (
          <Stack gap="sm">
            <RouteFilterFields legend="Filters for IPv4" ipv6={false} {...field('filters4')} submitted={submitted} />
            <RouteFilterFields legend="Filters for IPv6" ipv6 {...field('filters6')} submitted={submitted} />
            <OptionalFieldset
              legend="More options"
              empty={!values.diversity && !values.diversityFactor && !values.resendDelay && !values.smoothing}
            >
              <Stack gap="xs">
                <CheckField
                  label="Prefer ways over different radio channels (diversity)"
                  {...field('diversity')}
                  hint="Links on the same channel disturb each other. Set the channel of each interface too."
                />
                <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                  <TextField
                    label="Diversity factor"
                    inputMode="numeric"
                    placeholder="256"
                    {...field('diversityFactor')}
                    error={numberError(values.diversityFactor, 1, 256)}
                    hint="How much a link on another channel counts, of 256. The lower, the more such ways are preferred."
                  />
                  <TextField
                    label="Repeat after (ms)"
                    inputMode="numeric"
                    placeholder="2000"
                    {...field('resendDelay')}
                    error={numberError(values.resendDelay, 20, 655340)}
                    hint="When an important message without an answer is sent again."
                  />
                  <TextField
                    label="Smoothing (seconds)"
                    inputMode="numeric"
                    placeholder="4"
                    {...field('smoothing')}
                    error={numberError(values.smoothing, 0, 65534)}
                    hint="Keeps routes from switching back and forth when costs change. 0 switches it off."
                  />
                </SimpleGrid>
              </Stack>
            </OptionalFieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
