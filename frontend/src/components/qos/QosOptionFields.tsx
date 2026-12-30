import { SimpleGrid, Stack } from '@mantine/core'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import type { HasField } from '../../lib/formFields'
import {
  curveError,
  QOS_POLICY_TYPES,
  rateError,
  type QosOption,
  type QosOptions,
} from '../../lib/qosPolicyForm'
import CheckField from '../CheckField'
import Fieldset from '../Fieldset'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'
import { DscpField } from './QosMatchFields'

type TextOption = { [K in QosOption]: QosOptions[K] extends string ? K : never }[QosOption]

const ACTIONS = ['drop', 'ok', 'continue', 'reclassify', 'pipe']
const QUEUE_TYPES = ['drop-tail', 'fair-queue', 'fq-codel', 'priority', 'random-detect']
const FLOW_ISOLATION = [
  ...['blind', 'src-host', 'dst-host', 'host', 'flow'],
  ...['dual-src-host', 'dual-dst-host', 'triple-isolate'],
]
const NO_UNIT = 'A number without a unit is in kbit.'

export interface QosOptionFieldsProps {
  type: string
  /** What the options are of. */
  of: 'policy' | 'class' | 'default'
  values: QosOptions
  onChange: (values: Partial<QosOptions>) => void
  submitted: boolean
  hasField: HasField
  /** Whether VyOS rejects it without a bandwidth or a rate. */
  isChecked: boolean
  /** Leaves out all others. */
  only?: QosOption[]
}

/** The options that a policy, a class or a default class of this type has. */
export default function QosOptionFields({
  type,
  of,
  values,
  onChange,
  submitted,
  hasField,
  isChecked,
  only,
}: QosOptionFieldsProps) {
  const { options, classes } = QOS_POLICY_TYPES[type]
  const known = (of === 'policy' ? options : of === 'class' ? classes?.options : classes?.defaultOptions) ?? []
  const has = (option: QosOption) =>
    known.includes(option) && (!only || only.includes(option)) && hasField(values, option)
  const field = <K extends QosOption>(option: K) => ({
    value: values[option],
    onChange: (value: QosOptions[K]) => onChange({ [option]: value }),
  })

  /** A field for a number with a unit in its label, if this type has it. */
  const number = (option: TextOption, label: string, placeholder: string, from: number, to: number, hint?: string) =>
    has(option) && (
      <TextField
        label={label}
        inputMode="numeric"
        placeholder={placeholder}
        {...field(option)}
        error={numberError(values[option], from, to)}
        hint={hint}
      />
    )

  // A shaper and its classes use the speed of the interface.
  const isAuto = (type.startsWith('shaper') || type === 'random-detect') && of !== 'default'
  const needsBandwidth = !isAuto && type !== 'cake' && type !== 'network-emulator'
  const isFair = type === 'fair-queue' || (type === 'round-robin' && of === 'default')
  const defaultQueue = type === 'shaper' ? 'fq-codel' : isFair ? 'fair-queue' : 'drop-tail'
  const queue = values.queueType || defaultQueue
  const isCodel = type === 'fq-codel' || (has('queueType') && queue === 'fq-codel')
  const isRed = has('averagePacket') && queue === 'random-detect'

  function bandwidthError() {
    const bandwidth = values.bandwidth.trim()
    if (isAuto && bandwidth === 'auto') return
    if (submitted && isChecked && needsBandwidth && !bandwidth) return 'Enter a bandwidth.'
    return rateError(bandwidth)
  }

  function queueLimitError() {
    if (type === 'fq-codel') return numberError(values.queueLimit, 2, 10999)
    if (queue === 'fair-queue') return numberError(values.queueLimit, 1, 127)
    return numberError(values.queueLimit, 1, 4294967295)
  }

  return (
    <Stack gap="xs">
      {has('description') && (
        <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
      )}
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        {has('bandwidth') && (
          <TextField
            label="Bandwidth"
            required={needsBandwidth}
            placeholder={isAuto ? 'auto' : needsBandwidth ? '10mbit' : 'no limit'}
            {...field('bandwidth')}
            error={bandwidthError()}
            hint={`${BANDWIDTH_HINTS[type]?.[of] ?? ''} Such as 10mbit, or 50% of the whole. ${NO_UNIT}`.trim()}
          />
        )}
        {has('ceiling') && (
          <TextField
            label="Up to"
            placeholder="the bandwidth"
            {...field('ceiling')}
            error={values.ceiling.trim() === 'auto' ? false : rateError(values.ceiling)}
            hint="How much it can use while the other classes don't need theirs."
          />
        )}
        {has('burst') && (
          <TextField
            label="Burst"
            placeholder="15k"
            {...field('burst')}
            error={
              values.burst.trim() &&
              !/^\d+(\.\d+)?([kmg]i?)?(b|bit)?$/i.test(values.burst.trim()) &&
              'Enter a size like 15k.'
            }
            hint="How many bytes can go over the bandwidth for a moment."
          />
        )}
        {number('latency', 'Longest delay (ms)', '50', 0, 4096, 'Packets that would have to wait longer are dropped.')}
        {number('mtu', 'MTU (bytes)', 'automatic', 256, 65535, 'Larger packets count as over the limit.')}
        {has('exceed') && (
          <SelectField
            label="Over the limit"
            options={ACTIONS}
            empty="Default (drop)"
            {...field('exceed')}
            hint="ok lets the packets through, and reclassify looks for another class."
          />
        )}
        {has('notExceed') && (
          <SelectField label="Within the limit" options={ACTIONS} empty="Default (ok)" {...field('notExceed')} />
        )}
        {number('quantum', 'Bytes for each turn', 'automatic', 1, 4294967295, 'A class with more gets a larger share.')}
        {has('priority') &&
          (type === 'shaper'
            ? number(
                'priority',
                'Priority',
                of === 'default' ? '20' : 'none',
                0,
                of === 'default' ? 7 : 20,
                'Classes with a lower number get free bandwidth first, and their matches are checked first.',
              )
            : number('priority', 'Priority', '20', 0, 20, 'The matches of a class with a lower number are checked first.'))}
        {has('setDscp') && (
          <DscpField
            label="Set DSCP"
            placeholder="unchanged"
            {...field('setDscp')}
            hint="Marks the packets with this priority for the next routers."
          />
        )}
        {has('queueType') && (
          <SelectField
            label="Queue"
            options={QUEUE_TYPES}
            empty={`Default (${defaultQueue})`}
            {...field('queueType')}
            hint="How packets wait: drop-tail in their order, fair-queue and fq-codel so that no connection holds up the others, priority by their DSCP, and random-detect drops some before the queue is full."
          />
        )}
        {has('queueLimit') && (
          <TextField
            label="Queue length (packets)"
            inputMode="numeric"
            placeholder={{ 'fq-codel': '10240', 'fair-queue': '127' }[type] ?? 'automatic'}
            {...field('queueLimit')}
            error={queueLimitError()}
          />
        )}
        {(isCodel || values.codelQuantum) &&
          number('codelQuantum', 'Bytes for each connection', '1514', 0, 1048576, 'How much a connection can send in its turn.')}
        {(isCodel || values.flows) && number('flows', 'Connections', '1024', 1, 65536, 'How many are kept apart.')}
        {(isCodel || values.target) &&
          number('target', 'Accepted delay (ms)', '5', 0, 4294967295, 'Packets are dropped when they always wait longer.')}
        {(isCodel || values.interval) &&
          number('interval', 'Measured over (ms)', '100', 0, 4294967295, 'About the time to the other side and back.')}
        {(isRed || values.averagePacket) && number('averagePacket', 'Average packet (bytes)', '1024', 16, 10240)}
        {(isRed || values.minThreshold) &&
          number('minThreshold', 'Drop from (packets)', '9', 0, 4096, 'Below this queue length, nothing is dropped.')}
        {(isRed || values.maxThreshold) &&
          number('maxThreshold', 'Drop most at (packets)', '18', 0, 4096, 'Above this queue length, everything is dropped.')}
        {(isRed || values.markProbability) &&
          number('markProbability', 'One packet of', '10', 1, 4294967295, 'How many packets are dropped at most: one of this many.')}
        {number(
          'hashInterval',
          'Mix again after (seconds)',
          'never',
          0,
          2147483647,
          'Connections that share a queue by chance then get another one.',
        )}
        {number('delay', 'Delay (ms)', 'none', 0, 65535, 'Every packet waits this long.')}
        {number('loss', 'Lost packets (%)', '0', 0, 100)}
        {number('duplicate', 'Packets sent twice (%)', '0', 0, 100)}
        {number('corruption', 'Damaged packets (%)', '0', 0, 100, 'With one wrong bit.')}
        {has('reordering') && (
          <TextField
            label="Out of order (%)"
            inputMode="numeric"
            placeholder="0"
            {...field('reordering')}
            error={
              numberError(values.reordering, 0, 100) ??
              // tc doesn't accept it then.
              (Number(values.reordering) > 0 && !(Number(values.delay) > 0) && 'Needs a delay.')
            }
            hint="These packets are sent at once and overtake the ones that wait."
          />
        )}
        {number('rtt', 'Round trip (ms)', '100', 1, 1000000000, 'The usual time to the other side and back.')}
        {has('flowIsolation') && (
          <SelectField
            label="Fairness between"
            options={FLOW_ISOLATION}
            empty="Default (triple-isolate)"
            {...field('flowIsolation')}
            hint="What gets an equal share: connections (flow), hosts, or with triple-isolate and dual- first hosts, then their connections. blind turns it off."
          />
        )}
      </SimpleGrid>
      {has('natLookup') && (
        <CheckField
          label="Look behind NAT"
          {...field('natLookup')}
          hint="Needed for fairness between internal hosts, because they all have the same address after source NAT."
        />
      )}
      {has('keepGso') && (
        <CheckField
          label="Don't split large packets"
          {...field('keepGso')}
          hint="Needs less CPU at high rates, but other packets wait longer."
        />
      )}
      {has('ackFilter') && (
        <CheckField
          label="Drop needless ACKs"
          {...field('ackFilter')}
          hint="For uplinks that are much slower than the downlink."
        />
      )}
      {values.ackFilter && has('ackFilterAggressive') && <CheckField label="Drop even more ACKs" {...field('ackFilterAggressive')} />}
      {has('linkshareM2') && <CurveFields values={values} onChange={onChange} submitted={submitted && isChecked} />}
    </Stack>
  )
}

const BANDWIDTH_HINTS: Record<string, Partial<Record<QosOptionFieldsProps['of'], string>>> = {
  shaper: {
    policy: 'Slightly less than the uplink has, so that packets wait here and not at the provider. auto takes the speed of the interface.',
    class: 'What the class always gets.',
    default: 'What traffic without a class always gets.',
  },
  'shaper-hfsc': { policy: 'Slightly less than the uplink has. auto takes the speed of the interface.' },
  limiter: { class: 'The limit for this class.', default: 'The limit for traffic without a class.' },
  cake: { policy: 'Slightly less than the uplink has.' },
  'random-detect': { policy: 'Of the uplink. auto takes the speed of the interface.' },
  'network-emulator': { policy: 'The speed of the bad line.' },
}

const CURVES = [
  { name: 'linkshare', legend: 'Share', hint: 'What it gets, compared with the other classes.' },
  { name: 'realtime', legend: 'Guarantee', hint: 'What it always gets, also when the others need more.' },
  { name: 'upperlimit', legend: 'Upper limit', hint: 'What it never goes over.' },
] as const

function CurveFields({ values, onChange, submitted }: Pick<QosOptionFieldsProps, 'values' | 'onChange' | 'submitted'>) {
  const gap = curveError(values)

  return (
    <>
      {CURVES.map(({ name, legend, hint }) => {
        const m1 = values[`${name}M1`]
        const d = values[`${name}D`]
        const m2 = values[`${name}M2`]
        const fields = (
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <TextField
              label="Rate"
              required={name === 'linkshare' && !values.realtimeM2.trim()}
              placeholder="10mbit"
              value={m2}
              onChange={(value) => onChange({ [`${name}M2`]: value })}
              error={
                (submitted && !m2.trim() && m1.trim() && 'Enter a rate.') ||
                (submitted && name === 'linkshare' && gap && `Enter ${gap}.`) ||
                rateError(m2)
              }
              hint={`${hint} Such as 10mbit, or 50% of the interface. ${NO_UNIT}`}
            />
            <TextField
              label="Rate at first"
              placeholder="the same"
              value={m1}
              onChange={(value) => onChange({ [`${name}M1`]: value })}
              error={rateError(m1)}
              hint="A higher rate for the first moments keeps the delay short."
            />
            <TextField
              label="For (ms)"
              required={!!m1.trim()}
              inputMode="numeric"
              value={d}
              onChange={(value) => onChange({ [`${name}D`]: value })}
              error={(submitted && m1.trim() && !d.trim() && 'Enter a time.') || numberError(d, 0, 65535)}
              hint="How long the rate at first applies."
            />
          </SimpleGrid>
        )
        return name === 'linkshare' ? (
          <Fieldset key={name} legend={legend}>
            {fields}
          </Fieldset>
        ) : (
          <OptionalFieldset key={name} legend={legend} empty={!m1 && !d && !m2}>
            {fields}
          </OptionalFieldset>
        )
      })}
    </>
  )
}
