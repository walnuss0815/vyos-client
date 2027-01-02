import { Alert, Anchor, List, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useKernelRules } from '../../hooks/useKernelRules'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import type { useVpp } from '../../hooks/useVpp'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import { isEthernetInterface } from '../../lib/interfaceType'
import { interfaceUses } from '../../lib/interfaceUses'
import { parseSystemOptions } from '../../lib/systemOptionsForm'
import {
  blankCard,
  buffersError,
  HEAP_MIN,
  kernelGroupOf,
  missingResources,
  pageError,
  queuesError,
  sizeError,
  STATS_MIN,
  VPP,
  vppNeeds,
  vppSettingsToOps,
  type VppCard,
  type VppSettings,
} from '../../lib/vppForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import SuggestField from '../SuggestField'
import { OptionGroup } from '../system/OptionGroup'
import TextField from '../TextField'

const PAGES = ['4K', '2M', '1G']
const LOG_LEVELS = ['disabled', 'emerg', 'alert', 'crit', 'error', 'warn', 'notice', 'info', 'debug']
const MAX = 4_294_967_295

interface VppSettingsFormProps {
  vpp: ReturnType<typeof useVpp>
  /** For the form that switches VPP on. */
  onClose?: () => void
}

/** The cards, processor cores and memory of VPP. */
export default function VppSettingsForm({ vpp: { settings, trees, cards }, onClose }: VppSettingsFormProps) {
  const ports = useInterfaceNames().filter(isEthernetInterface)
  const onRouter = useQueuedConfig('interfaces').data?.data
  const { connection } = useConnectionWarnings(onRouter)
  const kernelRules = useKernelRules()
  const { committed } = settings

  /** What VPP itself does with a card that is about to leave it. */
  function usesInVpp(card: string): string[] {
    const { settings: _, ...features } = (trees.vpp ?? {}) as Record<string, unknown>
    const vppInterfaces = { vpp: (trees.interfaces as Record<string, unknown> | undefined)?.vpp }
    return interfaceUses({ vpp: features, interfaces: vppInterfaces }, card)
  }

  return (
    <SettingsForm<VppSettings>
      target={VPP}
      saved={settings}
      committed={committed}
      toOps={vppSettingsToOps}
      onClose={onClose}
      long={!onClose}
    >
      {({ values, update, submitted, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        const needs = vppNeeds(values)
        const missing = missingResources(needs, parseSystemOptions(trees.system))
        const names = values.cards.map(({ name }) => name.trim())
        const changed = vppSettingsToOps(settings, values).length > 0
        const own = [...new Set([...names, ...committed.cards.map(({ name }) => name)])].flatMap(
          (name) => (name && connection(name)) || [],
        )
        const removed = cards.filter((name) => !names.includes(name)).filter((name) => usesInVpp(name).length > 0)

        function nameError({ name }: VppCard) {
          const card = name.trim()
          if (!card) return submitted && 'Enter a network card.'
          if (names.filter((other) => other === card).length > 1) return 'Already in the list. Enter another one.'
          if (!isEthernetInterface(card)) return 'Enter an Ethernet port like eth1, without a VLAN.'
          const group = kernelGroupOf(card, trees.interfaces)
          if (group) return `Take it out of ${group} first. VPP has bonds and bridges of its own.`
        }

        return (
          <Stack gap="sm">
            {changed && own.length > 0 && (
              <Alert color="red" title="You can lose access">
                {own[0]} It stops for about 15 seconds while VPP starts, and for good if VPP can&apos;t use the card. Use
                Safe apply, and have a monitor or the console of the virtual machine at hand.
              </Alert>
            )}
            {missing.length > 0 && (
              <Alert color="yellow" py="xs" title="The router isn't ready for these settings">
                <List size="sm">
                  {missing.map((text) => (
                    <List.Item key={text}>{text}</List.Item>
                  ))}
                </List>
                Enter this under{' '}
                <Anchor component={Link} to="/system/options" inherit>
                  System Options
                </Anchor>
                , in “Reserved CPUs and memory”. Then commit, save and restart the router before you commit the changes
                here.
              </Alert>
            )}
            <EntriesField
              legend="Network cards"
              entryName="card"
              entries={values.cards}
              onChange={(cards) => update('cards', cards)}
              blank={blankCard}
              error={
                removed.length > 0
                  ? `${removed[0]} is still used by ${new Intl.ListFormat('en').format(usesInVpp(removed[0]))}.`
                  : submitted && values.cards.length === 0 && 'VPP needs at least one card.'
              }
            >
              {(card, change, isNew) => {
                const lost = kernelRules(card.name.trim())
                const { rxQueues, txQueues, rxDescriptors, txDescriptors } = card
                return (
                  <Stack gap="xs">
                    <SuggestField
                      label="Card"
                      required={isNew}
                      locked={!isNew}
                      placeholder="eth1"
                      suggestions={ports.filter((port) => !names.includes(port))}
                      value={card.name}
                      onChange={(name) => change({ name })}
                      error={isNew && nameError(card)}
                    />
                    {lost.length > 0 && (
                      <Text size="xs" c="yellow">
                        No longer applies to what VPP forwards between its cards: {lost.join(', ')}.
                      </Text>
                    )}
                    <OptionalFieldset
                      legend="Queues"
                      empty={!rxQueues && !txQueues && !rxDescriptors && !txDescriptors}
                      folded="Automatic"
                    >
                      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                        <TextField
                          label="Receive queues"
                          inputMode="numeric"
                          placeholder="1"
                          value={rxQueues}
                          onChange={(rxQueues) => change({ rxQueues })}
                          error={queuesError(rxQueues, values.cores)}
                          hint="With several, more than one core can take packets from the card."
                        />
                        <TextField
                          label="Send queues"
                          inputMode="numeric"
                          placeholder={String(needs.cores)}
                          value={txQueues}
                          onChange={(txQueues) => change({ txQueues })}
                          error={queuesError(txQueues, values.cores)}
                          hint="One for each core by itself."
                        />
                        <TextField
                          label="Places in a receive queue"
                          inputMode="numeric"
                          placeholder="1024"
                          value={rxDescriptors}
                          onChange={(rxDescriptors) => change({ rxDescriptors })}
                          error={numberError(rxDescriptors, 256, 32768)}
                          hint="More of them lose fewer packets when many arrive at once, but need more buffers."
                        />
                        <TextField
                          label="Places in a send queue"
                          inputMode="numeric"
                          placeholder="1024"
                          value={txDescriptors}
                          onChange={(txDescriptors) => change({ txDescriptors })}
                          error={numberError(txDescriptors, 256, 32768)}
                        />
                      </SimpleGrid>
                    </OptionalFieldset>
                  </Stack>
                )
              }}
            </EntriesField>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Processor cores"
                inputMode="numeric"
                placeholder="1"
                {...field('cores')}
                error={numberError(values.cores, 1, 512)}
                hint="Busy all the time, also without traffic. They have to be reserved first, and two more are left for the router."
              />
              <TextField
                label="Main memory"
                placeholder="3G"
                {...field('heapSize')}
                error={sizeError(values.heapSize, HEAP_MIN, values.heapPage)}
                hint="Mostly for routes: about 2 million IPv4 routes for each gigabyte. At least 1G."
              />
            </SimpleGrid>
            <Text size="xs" c="dimmed">
              With these settings, VPP needs{' '}
              {new Intl.ListFormat('en').format([
                needs.cores === 1 ? '1 reserved CPU' : `${needs.cores} reserved CPUs`,
                ...(needs.pages2M > 0 ? [`${needs.pages2M} memory pages of 2 MB`] : []),
                ...(needs.pages1G > 0 ? [`${needs.pages1G} memory pages of 1 GB`] : []),
              ])}
              . With several NUMA nodes, it needs more.
            </Text>

            <OptionGroup
              legend="Load and special functions"
              values={[
                values.rxMode,
                values.pollSleep,
                values.ipsec,
                values.ignoreKernelRoutes,
                values.unsupportedCards,
                values.logLevel,
              ]}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SelectField
                  label="Look for packets"
                  options={['polling', 'interrupt', 'adaptive']}
                  labels={{
                    polling: 'All the time (polling)',
                    interrupt: 'When the card says so (interrupt)',
                    adaptive: 'Depending on the load (adaptive)',
                  }}
                  empty="Default (all the time)"
                  {...field('rxMode')}
                  hint="All but polling save power, but many cards can't do it, such as virtio."
                />
                <TextField
                  label="Pause between rounds (µs)"
                  inputMode="numeric"
                  placeholder="0"
                  {...field('pollSleep')}
                  error={numberError(values.pollSleep, 0, 500000)}
                  hint="Lowers the load of the cores, but each packet can wait that long."
                />
                <SelectField
                  label="Log level"
                  options={LOG_LEVELS}
                  empty="Default"
                  {...field('logLevel')}
                />
              </SimpleGrid>
              <CheckField
                label="Encrypt IPsec in VPP"
                {...field('ipsec')}
                hint="For tunnels whose traffic only uses cards of VPP. VyOS then rejects a few rare encryption methods."
              />
              <CheckField
                label="Ignore routes through other cards"
                {...field('ignoreKernelRoutes')}
                hint="Saves memory. Devices behind VPP then can't reach what is behind a card outside of VPP."
              />
              <CheckField
                label="Allow cards that VyOS has not tested"
                {...field('unsupportedCards')}
                hint="Tested are some cards from Intel (E810) and Mellanox (ConnectX-5 and 6), and those of common virtual machines. There is no support from VyOS for others."
              />
            </OptionGroup>

            <OptionGroup
              legend="More about memory"
              values={[
                values.heapPage,
                values.statsSize,
                values.statsPage,
                values.nodeCounters,
                values.physmemSize,
                values.buffers,
                values.bufferSize,
                values.bufferPage,
                values.ipv6Heap,
                values.ipv6Buckets,
                values.macLimit,
              ]}
            >
              <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                <SelectField
                  label="Pages of the main memory"
                  options={PAGES}
                  empty="Default (2M)"
                  {...field('heapPage')}
                  error={pageError(values.heapPage, values.heapSize, '3G')}
                  hint="2M and 1G have to be reserved first. 4K takes normal memory and is slower."
                />
                <TextField
                  label="Memory for counters"
                  placeholder="128M"
                  {...field('statsSize')}
                  error={sizeError(values.statsSize, STATS_MIN, values.statsPage)}
                  hint="More is needed for many routes and cores. At least 128M."
                />
                <SelectField
                  label="Pages of the counters"
                  options={PAGES}
                  empty="Default (2M)"
                  {...field('statsPage')}
                  error={pageError(values.statsPage, values.statsSize, '128M')}
                />
                <TextField
                  label="Packet buffers"
                  placeholder="auto"
                  {...field('buffers')}
                  error={buffersError(values.buffers, needs.minBuffers)}
                  hint={`For each NUMA node. These cards need ${needs.minBuffers}.`}
                />
                <TextField
                  label="Size of a buffer (bytes)"
                  inputMode="numeric"
                  placeholder="2048"
                  {...field('bufferSize')}
                  error={numberError(values.bufferSize, 0, MAX)}
                  hint="Larger packets are split, which takes time. For an MTU of 9000, 9216 avoids that."
                />
                <SelectField
                  label="Pages of the buffers"
                  options={PAGES}
                  empty="Default (2M)"
                  {...field('bufferPage')}
                />
                <TextField
                  label="Limit for buffers"
                  placeholder="16G"
                  {...field('physmemSize')}
                  error={sizeError(values.physmemSize)}
                />
                <TextField
                  label="Memory for IPv6 routes"
                  placeholder="32M"
                  {...field('ipv6Heap')}
                  error={sizeError(values.ipv6Heap)}
                />
                <TextField
                  label="IPv6 hash buckets"
                  inputMode="numeric"
                  placeholder="65536"
                  {...field('ipv6Buckets')}
                  error={numberError(values.ipv6Buckets, 1, MAX)}
                />
                <TextField
                  label="Known MAC addresses"
                  inputMode="numeric"
                  placeholder="4194304"
                  {...field('macLimit')}
                  error={numberError(values.macLimit, 1, MAX)}
                  hint="At most, in all bridges of VPP."
                />
              </SimpleGrid>
              <CheckField
                label="Count for each part of VPP"
                {...field('nodeCounters')}
                hint="To find out where time or packets get lost, such as with the Prometheus exporter. Costs a little speed."
              />
            </OptionGroup>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
