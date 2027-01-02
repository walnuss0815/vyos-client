import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useEthernetCard } from '../../hooks/useEthernetCard'
import {
  fixedSpeed,
  INTERRUPT_LIMITS,
  OFFLOADS,
  ringError,
  speedLabel,
  speedOptions,
  withFixedSpeed,
  type EthernetValues,
  type InterruptFlag,
  type InterruptNumber,
  type Offload,
} from '../../lib/ethernetForm'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import { interfacePath } from '../../lib/interfaceParse'
import CheckField from '../CheckField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'
import CommonOptions from './CommonOptions'
import EapolFields from './EapolFields'
import type { TypeFieldsProps } from './InterfaceForm'

type Labels<K extends string> = Record<K, { label: string; hint?: string }>

const OFFLOAD_LABELS: Labels<Offload> = {
  gro: { label: 'Join received packets (GRO)', hint: 'The router then handles a few large packets instead of many small ones.' },
  gso: { label: 'Split sent packets late (GSO)', hint: 'The same for packets that the router sends.' },
  tso: { label: 'Let the card split TCP packets (TSO)' },
  sg: { label: 'Let the card collect the parts of a packet (SG)', hint: 'The two options for splitting packets need it.' },
  rx: { label: 'Let the card check received packets (RX checksums)' },
  rps: { label: 'Spread the work over the CPUs (RPS)', hint: 'Helps if a fast link keeps one CPU busy while the others are idle.' },
  rfs: { label: 'Prefer the CPU of the program (RFS)', hint: 'For traffic to the router itself, together with RPS.' },
  lro: { label: 'Let the card join received packets (LRO)', hint: 'Not for a router: forwarded packets can get lost. GRO does the same without that problem.' },
  'hw-tc-offload': { label: 'Let the card forward known connections', hint: 'Needed for a flowtable of the firewall that works in hardware.' },
}

const COMMON_FLAGS: Partial<Labels<InterruptFlag>> = {
  'adaptive-rx': { label: 'Adapt to the incoming traffic', hint: 'The card then chooses the times itself.' },
  'adaptive-tx': { label: 'Adapt to the outgoing traffic' },
}
const COMMON_NUMBERS: Partial<Labels<InterruptNumber>> = {
  'rx-usecs': { label: 'Incoming: wait (µs)', hint: 'How long the card collects packets before it wakes up the CPU. More saves CPU time, less answers faster.' },
  'rx-frames': { label: 'Incoming: packets', hint: 'Wakes up the CPU earlier once there are as many packets.' },
  'tx-usecs': { label: 'Outgoing: wait (µs)' },
  'tx-frames': { label: 'Outgoing: packets' },
}
const RARE_FLAGS: Partial<Labels<InterruptFlag>> = {
  'cqe-mode-rx': { label: 'Incoming: wait from the last packet (CQE mode)', hint: 'Usually, the time starts with the first one.' },
  'cqe-mode-tx': { label: 'Outgoing: wait from the last packet (CQE mode)' },
}
const RARE_NUMBERS: Partial<Labels<InterruptNumber>> = {
  'rx-usecs-irq': { label: 'Incoming, CPU busy: wait (µs)', hint: 'While the CPU still works on the packets before.' },
  'rx-frames-irq': { label: 'Incoming, CPU busy: packets' },
  'tx-usecs-irq': { label: 'Outgoing, CPU busy: wait (µs)' },
  'tx-frames-irq': { label: 'Outgoing, CPU busy: packets' },
  'pkt-rate-low': { label: 'Little traffic: below (packets/s)', hint: 'Below this rate, an adapting card uses the values for little traffic.' },
  'sample-interval': { label: 'Measure the rate every (s)' },
  'rx-usecs-low': { label: 'Little traffic, incoming: wait (µs)' },
  'rx-frame-low': { label: 'Little traffic, incoming: packets' },
  'tx-usecs-low': { label: 'Little traffic, outgoing: wait (µs)' },
  'tx-frame-low': { label: 'Little traffic, outgoing: packets' },
  'pkt-rate-high': { label: 'Much traffic: above (packets/s)', hint: 'Above this rate, an adapting card uses the values for much traffic.' },
  'stats-block-usecs': { label: 'Update the counters every (µs)' },
  'rx-usecs-high': { label: 'Much traffic, incoming: wait (µs)' },
  'rx-frame-high': { label: 'Much traffic, incoming: packets' },
  'tx-usecs-high': { label: 'Much traffic, outgoing: wait (µs)' },
  'tx-frame-high': { label: 'Much traffic, outgoing: packets' },
  'tx-aggr-max-bytes': { label: 'Send together: bytes', hint: 'Sends several packets at once, up to this size. Mostly for mobile modems.' },
  'tx-aggr-max-frames': { label: 'Send together: packets' },
  'tx-aggr-time-usecs': { label: 'Send together: wait (µs)' },
}

const entries = <K extends string>(labels: Partial<Labels<K>>) => Object.entries(labels) as [K, Labels<K>[K]][]

/** The options of the network card of a port, and those of any interface. */
export default function EthernetOptions(props: TypeFieldsProps<EthernetValues>) {
  const { name, values, update, hasField } = props
  const card = useEthernetCard(name)
  const { offloads, interrupts } = values
  const [before] = useState({ ringRx: values.ringRx, ringTx: values.ringTx })
  // VyOS only applies a number, so the old one stays until the router restarts.
  const removedRing = (['ringRx', 'ringTx'] as const).some((key) => before[key] && !values[key].trim())
  const cantSwitch =
    card?.offloads &&
    OFFLOADS.filter((key) => hasField(offloads, key) && !['rps', 'rfs', ...card.offloads!].includes(key))
  // VyOS accepts these options and does nothing.
  const ignored = cantSwitch?.filter((key) => offloads[key]) ?? []
  // With a fixed speed, the link is what that made of it, not what the card would choose.
  const nowSpeed =
    !card || fixedSpeed(values)
      ? ''
      : card.speedMbps
        ? ` (now ${speedLabel(`${card.speedMbps}/${card.duplex}`)})`
        : ' (no link at the moment)'
  const field = fieldOf<EthernetValues>({ values, update: (key, value) => update({ [key]: value }), hasField })
  const offload = fieldOf<EthernetValues['offloads']>({
    values: offloads,
    update: (key, value) => update({ offloads: { ...offloads, [key]: value } }),
    hasField,
  })
  const interrupt = fieldOf<EthernetValues['interrupts']>({
    values: interrupts,
    update: (key, value) => update({ interrupts: { ...interrupts, [key]: value } }),
    hasField,
  })

  const interruptFields = (flags: Partial<Labels<InterruptFlag>>, numbers: Partial<Labels<InterruptNumber>>) => (
    <Stack gap="xs">
      {entries(flags).map(([key, texts]) => (
        <CheckField key={key} {...texts} {...interrupt(key)} />
      ))}
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        {entries(numbers).map(([key, texts]) => (
          <TextField
            key={key}
            {...texts}
            inputMode="numeric"
            {...interrupt(key)}
            error={numberError(interrupts[key], 0, INTERRUPT_LIMITS[key])}
          />
        ))}
      </SimpleGrid>
    </Stack>
  )
  const areInterruptsEmpty = (labels: object) =>
    Object.keys(labels).every((key) => !interrupts[key as keyof typeof interrupts])

  return (
    <>
      <CommonOptions {...props} />

      <OptionalFieldset legend="Speed and flow control" empty={!fixedSpeed(values) && !values.noFlowControl}>
        <Stack gap="xs">
          <SelectField
            label="Speed"
            options={speedOptions(card?.modes)}
            labels={Object.fromEntries([...speedOptions(), '1000/half'].map((mode) => [mode, speedLabel(mode)]))}
            empty={`Automatic${nowSpeed}`}
            {...field('speed')}
            value={fixedSpeed(values)}
            onChange={(mode) => update(withFixedSpeed(mode))}
            hint={`Automatic is right for nearly all devices. Fix the speed only if the other side has a fixed one too: if the two differ, the link goes down or gets very slow.${
              card?.modes.length === 0 ? ` VyOS can't fix the speed of this card${card.driver && ` (${card.driver})`}.` : ''
            }`}
          />
          {card?.modes.length === 0 && fixedSpeed(values) && (
            <Alert color="yellow" py="xs">
              VyOS can't fix the speed of this card, so the speed that you set has no effect.
            </Alert>
          )}
          <CheckField
            label="No flow control"
            {...field('noFlowControl')}
            hint="Usually, a device that can't keep up asks the other side to pause. VyOS rejects this option if the card can't switch it."
          />
        </Stack>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Offloading"
        empty={!values.switchdev && OFFLOADS.every((key) => !offloads[key])}
      >
        <Stack gap="xs">
          {OFFLOADS.map((key) => (
            <CheckField
              key={key}
              {...OFFLOAD_LABELS[key]}
              hint={cantSwitch?.includes(key) ? "This card can't change it." : OFFLOAD_LABELS[key].hint}
              {...offload(key)}
            />
          ))}
          <CheckField
            label="Card as a switch (switchdev)"
            {...field('switchdev')}
            hint="Only for cards that can forward between virtual machines themselves."
          />
          {ignored.length > 0 && (
            <Alert color="yellow" py="xs">
              This card can't change {new Intl.ListFormat('en').format(ignored.map((key) => (key === 'hw-tc-offload' ? 'forwarding' : key.toUpperCase())))}. VyOS
              accepts it anyway and ignores it.
            </Alert>
          )}
        </Stack>
      </OptionalFieldset>

      <OptionalFieldset legend="Ring buffers" empty={!values.ringRx && !values.ringTx}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Incoming packets"
            inputMode="numeric"
            placeholder={card?.ringRxMax ? `up to ${card.ringRxMax}` : 'unchanged'}
            {...field('ringRx')}
            error={ringError(values.ringRx, card?.ringRxMax)}
            hint="How many packets can wait for the CPU. More helps if packets get lost under load."
          />
          <TextField
            label="Outgoing packets"
            inputMode="numeric"
            placeholder={card?.ringTxMax ? `up to ${card.ringTxMax}` : 'unchanged'}
            {...field('ringTx')}
            error={ringError(values.ringTx, card?.ringTxMax)}
          />
        </SimpleGrid>
        {removedRing && (
          <Alert color="yellow" py="xs" mt="xs">
            After you remove the number, the size stays until the router restarts.
          </Alert>
        )}
      </OptionalFieldset>

      <OptionalFieldset
        legend="Interrupts (coalescing)"
        help="VyOS ignores or rejects what the card can't do."
        empty={areInterruptsEmpty(interrupts)}
      >
        <Stack gap="xs">
          {interruptFields(COMMON_FLAGS, COMMON_NUMBERS)}
          <OptionalFieldset
            legend="Rare options"
            empty={areInterruptsEmpty(RARE_FLAGS) && areInterruptsEmpty(RARE_NUMBERS)}
          >
            {interruptFields(RARE_FLAGS, RARE_NUMBERS)}
          </OptionalFieldset>
        </Stack>
      </OptionalFieldset>

      <EapolFields
        path={interfacePath('ethernet', name)}
        eapol={values.eapol}
        onChange={(eapol) => update({ eapol })}
      />

      <OptionalFieldset legend="EVPN multihoming" empty={!values.evpnUplink}>
        <CheckField
          label="Leads to the VXLAN network (uplink)"
          {...field('evpnUplink')}
          hint="If all uplinks are down, the router also takes down its links to the devices, so that they use another router."
        />
      </OptionalFieldset>
    </>
  )
}
