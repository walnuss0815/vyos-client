import { Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { useFlowtableNames } from '../../hooks/useFlowtableNames'
import { useIsSince } from '../../hooks/useIsSince'
import { numberError } from '../../lib/fieldChecks'
import {
  blankRuleFormValues,
  bridgeConflict,
  LOG_LEVELS,
  usesGre,
  WEEKDAYS,
  weekdaysOf,
  type RuleAbilities,
  type RuleFormValues,
} from '../../lib/firewallRuleForm'
import type { RuleFamily } from '../../lib/firewallTypes'
import { fieldOf } from '../../lib/formFields'
import CheckField from '../CheckField'
import CheckGroupField from '../CheckGroupField'
import FirewallGroupField from '../FirewallGroupField'
import FlagSelectField from '../FlagSelectField'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import PacketTypeField from '../PacketTypeField'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const STATES = ['established', 'related', 'new', 'invalid']
const TCP_FLAGS = ['syn', 'ack', 'fin', 'rst', 'psh', 'urg', 'ecn', 'cwr']
const HELPERS = ['ftp', 'h323', 'nfs', 'pptp', 'rtsp', 'sip', 'sqlnet', 'tftp']
const ROUTE_TYPES = ['local', 'unicast', 'broadcast', 'multicast', 'anycast', 'blackhole', 'unreachable', 'prohibit']

const ICMP_TYPES = {
  ipv4: ['echo-request', 'echo-reply', 'destination-unreachable', 'time-exceeded', 'parameter-problem', 'redirect'],
  ipv6: [
    'echo-request',
    'echo-reply',
    'destination-unreachable',
    'packet-too-big',
    'time-exceeded',
    'parameter-problem',
    'nd-router-solicit',
    'nd-router-advert',
    'nd-neighbor-solicit',
    'nd-neighbor-advert',
  ],
}

const IPV4 = { icmp: 'ICMP', types: ICMP_TYPES.ipv4, ttl: 'TTL' }
const IPV6 = { icmp: 'ICMPv6', types: ICMP_TYPES.ipv6, ttl: 'Hop limit' }
const FIELDS = {
  icmpKeys: ['icmpTypeName', 'icmpType', 'icmpCode'],
  ttlKeys: ['ttlEqual', 'ttlAbove', 'ttlBelow'],
  setKey: 'setTtl',
} as const
const BRIDGE_IPV6_FIELDS = {
  icmpKeys: ['icmpv6TypeName', 'icmpv6Type', 'icmpv6Code'],
  ttlKeys: ['hopLimitEqual', 'hopLimitAbove', 'hopLimitBelow'],
  setKey: 'setHopLimit',
} as const

/** The fields for ICMP and the TTL. A bridge rule has those of both versions
 * of IP. */
function versionsOf(family: RuleFamily) {
  if (family === 'bridge') return [{ ...IPV4, ...FIELDS }, { ...IPV6, ...BRIDGE_IPV6_FIELDS }]
  return [{ ...(family === 'ipv6' ? IPV6 : IPV4), ...FIELDS }]
}

export interface RuleFieldsProps {
  family: RuleFamily
  can: RuleAbilities
  values: RuleFormValues
  onChange: (values: Partial<RuleFormValues>) => void
  /** For the fields that some choices require. */
  submitted?: boolean
}

const fieldsOf = ({ can, values, onChange }: RuleFieldsProps) =>
  fieldOf<RuleFormValues>({
    values,
    update: (key, value) => onChange({ [key]: value }),
    hasField: (_, key) => can.has(key as Parameters<RuleAbilities['has']>[0]),
  })

const BLANK = blankRuleFormValues()
const isBlank = (values: RuleFormValues, keys: (keyof RuleFormValues)[]) =>
  keys.every((key) => JSON.stringify(values[key]) === JSON.stringify(BLANK[key]))

/** A whole number or a range of them. */
function rangeError(input: string, from: number, to: number, negate = false) {
  const ends = (negate ? input.trim().replace(/^!/, '') : input.trim()).split('-')
  const valid = ends.length <= 2 && ends.every((end) => end && !numberError(end, from, to))
  if (input.trim() && (!valid || Number(ends[0]) > Number(ends.at(-1)))) {
    return `Enter a number from ${from} to ${to} or a range like ${from + 1}-${from + 9}.`
  }
}

const dateError = (input: string) => {
  const [, month, day] = /^\d{4}-(\d\d)-(\d\d)$/.exec(input.trim()) ?? []
  const valid = Number(month) >= 1 && Number(month) <= 12 && Number(day) >= 1 && Number(day) <= 31
  return input.trim() && !valid && 'Enter a date like 2026-12-24.'
}
const timeError = (input: string) =>
  input.trim() && !/^([01]\d|2[0-3])(:[0-5]\d){1,2}$/.test(input.trim()) && 'Enter a time like 08:30 or 18:00:59.'

const columns = (count: number) => ({ cols: { base: 1, xs: count }, spacing: 'xs', verticalSpacing: 'xs' })

/** What the actions queue, offload and synproxy need, and what notrack means. */
export function ActionFields(props: RuleFieldsProps) {
  const { family, values, onChange, submitted } = props
  const field = fieldsOf(props)

  if (values.action === 'offload') return <OffloadFields {...props} />

  if (values.action === 'notrack') {
    return (
      <Text size="xs" c="dimmed">
        {family === 'bridge'
          ? 'Works for traffic that the router receives or passes on to other networks. Traffic between the ports of a bridge is still tracked if a bridge rule or Global Options match a connection state.'
          : "Also add a rule for the opposite direction: here, or in the raw ruleset output for what the router itself sends. NAT doesn't work for untracked traffic, and it has no connection state: the other rulesets need a rule without a state that accepts it. VyOS always tracks the traffic of interfaces in a VRF."}
      </Text>
    )
  }

  if (values.action === 'queue') {
    const fanout = values.queueOptions.includes('fanout')
    const toggle = (option: string) => (on: boolean) =>
      onChange({
        queueOptions: on ? [...values.queueOptions, option] : values.queueOptions.filter((other) => other !== option),
      })
    return (
      <Stack gap="xs">
        <TextField
          label="Queue number"
          placeholder="0"
          {...field('queue')}
          error={
            rangeError(values.queue, 0, 65535) ??
            (fanout && !values.queue.includes('-') && 'To spread packets, enter a range like 0-3.')
          }
          hint="Where the program on the router waits for packets, such as an intrusion prevention system. It decides what happens to them."
        />
        <CheckField
          label="Let packets through while no program waits"
          value={values.queueOptions.includes('bypass')}
          onChange={toggle('bypass')}
          hint="Otherwise they are dropped then."
        />
        <CheckField label="Spread packets over all queues of the range" value={fanout} onChange={toggle('fanout')} />
      </Stack>
    )
  }

  if (values.action === 'synproxy') {
    return (
      <Stack gap="xs">
        <Text size="xs" c="dimmed">
          The router answers new TCP connections itself, and only passes on those that are real. That also needs a rule
          with the action notrack for the SYN packets of this service in the raw ruleset prerouting and, in System &gt;
          More &gt; Connection tracking, that connections already open aren't picked up. Invalid packets must not have an
          action in Global Options. Choose a destination port, otherwise this affects all TCP connections, also to the
          router.
        </Text>
        <SimpleGrid {...columns(2)}>
          <TextField
            label="Segment size (MSS)"
            inputMode="numeric"
            placeholder="1460"
            {...field('synproxyMss')}
            error={
              numberError(values.synproxyMss, 501, 65535) ??
              (submitted && !values.synproxyMss.trim() && !values.synproxyWindowScale.trim() && 'Enter a size.')
            }
            hint="What the server behind the router uses: 1460 with an MTU of 1500."
          />
          <TextField
            label="Window scale"
            inputMode="numeric"
            placeholder="none"
            {...field('synproxyWindowScale')}
            error={numberError(values.synproxyWindowScale, 1, 14)}
            hint="Also what the server uses, usually 7."
          />
        </SimpleGrid>
      </Stack>
    )
  }
}

function OffloadFields(props: RuleFieldsProps) {
  return (
    <Stack gap="xs">
      <SuggestField
        label="Flowtable"
        required
        suggestions={useFlowtableNames()}
        {...fieldsOf(props)('offloadTarget')}
        error={props.submitted && !props.values.offloadTarget.trim() && 'Enter a flowtable.'}
        hint="From Firewall > Flowtables. It needs the interfaces that the traffic comes in and goes out through."
      />
      <Text size="xs" c="dimmed">
        The rest of the connection then bypasses the rules. This packet itself goes on with the next rule, so a later
        one has to accept it. Usually, this is the first rule, for the connection states established and related.
      </Text>
    </Stack>
  )
}

/** What a bridge sees of a packet besides its addresses. */
export function EthernetFields(props: RuleFieldsProps) {
  const field = fieldsOf(props)
  const types = ['802.1q', '802.1ad', 'arp', 'ipv4', 'ipv6']
  const typeError = (type: string) =>
    type.trim() && !types.includes(type.trim().replace(/^!/, '')) && `Use one of ${types.join(', ')}.`

  return (
    <Fieldset legend="Ethernet and VLAN">
      <SimpleGrid {...columns(2)}>
        <SuggestField
          label="Ethernet type"
          placeholder="any"
          suggestions={types}
          {...field('ethernetType')}
          error={typeError(props.values.ethernetType) || bridgeConflict(props.values)}
          hint="What the frame carries. 802.1q stands for all frames with a VLAN tag, whatever is in it. With ! in front, everything but that."
        />
        <TextField
          label="VLAN ID"
          placeholder="any"
          {...field('vlanId')}
          error={rangeError(props.values.vlanId, 0, 4095)}
          hint="A number or a range like 10-20. Only frames with a tag have one."
        />
        <SuggestField
          label="Type inside the VLAN"
          placeholder="any"
          suggestions={types}
          {...field('vlanEthernetType')}
          error={typeError(props.values.vlanEthernetType)}
        />
        <TextField
          label="VLAN priority"
          placeholder="any"
          {...field('vlanPriority')}
          error={rangeError(props.values.vlanPriority, 0, 7)}
          hint="From 0 to 7, or a range like 1-3."
        />
      </SimpleGrid>
    </Fieldset>
  )
}

/** The conditions that most rules need, so they are always visible. */
export function ConnectionFields(props: RuleFieldsProps) {
  const { family, can, values } = props
  const field = fieldsOf(props)
  const both = "Can't be combined with an interface."
  const stateField = (advice: string) => (
    <CheckGroupField
      label="Connection state"
      options={STATES}
      {...field('state')}
      error={values.action === 'synproxy' && values.state.length > 0 && "synproxy can't match a connection state."}
      hint={`Without a choice, all. Established: a reply was already seen. Related: belongs to an existing connection, such as an ICMP error. Invalid: fits to no connection. ${advice}`}
    />
  )

  if (can.isPolicy) {
    return (
      <OptionalFieldset legend="Connection state" empty={isBlank(values, ['state'])}>
        {stateField(
          'Usually left empty: a rule for new connections only would send the rest of each connection another way.',
        )}
      </OptionalFieldset>
    )
  }

  return (
    <Fieldset legend={can.has('state') ? 'Connection and interfaces' : 'Interfaces'}>
      <Stack gap="xs">
        {can.has('state') && stateField('Usually the first rule accepts established and related.')}
        {can.has('inboundInterface') && (
          <SimpleGrid {...columns(2)}>
            <InterfaceField
              label="Inbound interface"
              placeholder="any"
              {...field('inboundInterface')}
              hint={`${
                family === 'bridge' ? 'A port of the bridge, never the bridge itself. ' : ''
              }eth* matches all names that start with eth, and !eth0 all but eth0.`}
            />
            <FirewallGroupField
              type="interface-group"
              label="Inbound interface group"
              {...field('inboundInterfaceGroup')}
              error={values.inboundInterface.trim() && values.inboundInterfaceGroup.trim() && both}
            />
          </SimpleGrid>
        )}
        {can.has('outboundInterface') && (
          <SimpleGrid {...columns(2)}>
            <InterfaceField
              label="Outbound interface"
              placeholder="any"
              {...field('outboundInterface')}
              hint={family === 'bridge' ? 'A port of the bridge, never the bridge itself.' : undefined}
            />
            <FirewallGroupField
              type="interface-group"
              label="Outbound interface group"
              {...field('outboundInterfaceGroup')}
              error={values.outboundInterface.trim() && values.outboundInterfaceGroup.trim() && both}
            />
          </SimpleGrid>
        )}
      </Stack>
    </Fieldset>
  )
}

const TIMEOUT_HINT =
  'Like 30s, 10m, 12h or 7d, counted from the last match. Without a time, it stays. Every commit that changes the firewall empties the group.'

/** For temporary blocking and port knocking. */
export function AddToGroupFields(props: RuleFieldsProps) {
  const { family, can, values } = props
  const field = fieldsOf(props)
  const mixesUpSides = !useIsSince(2026, 11)
  if (!can.has('addSourceTo')) return

  const type = family === 'ipv6' ? 'dynamic-ipv6-address-group' : 'dynamic-address-group'
  const groupError = (group: string, timeout: string) =>
    group.startsWith('!') ? 'Enter a group without !.' : !group.trim() && timeout.trim() && 'Choose a group.'
  const timeoutError = (timeout: string) =>
    timeout.trim() && !/^\d+[smhd]$/.test(timeout.trim()) && 'Enter a time like 30s, 10m, 12h or 7d.'

  return (
    <OptionalFieldset
      legend="Remember addresses in a dynamic group"
      empty={isBlank(values, ['addSourceTo', 'addSourceFor', 'addDestinationTo', 'addDestinationFor'])}
    >
      <Stack gap="xs">
        <Text size="xs" c="dimmed">
          Each match adds the address to the group, for other rules to use. This happens in addition to the action.
        </Text>
        <SimpleGrid {...columns(2)}>
          <FirewallGroupField
            type={type}
            label="Add source to"
            {...field('addSourceTo')}
            error={groupError(values.addSourceTo, values.addSourceFor)}
          />
          <TextField
            label="Remove source after"
            placeholder="never"
            {...field('addSourceFor')}
            error={timeoutError(values.addSourceFor)}
            hint={TIMEOUT_HINT}
          />
          <FirewallGroupField
            type={type}
            label="Add destination to"
            {...field('addDestinationTo')}
            error={groupError(values.addDestinationTo, values.addDestinationFor)}
            hint={mixesUpSides ? 'By mistake, this version of VyOS adds the source instead if you enter no time.' : undefined}
          />
          <TextField
            label="Remove destination after"
            placeholder="never"
            {...field('addDestinationFor')}
            error={timeoutError(values.addDestinationFor)}
            hint={TIMEOUT_HINT}
          />
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

export function LimitFields(props: RuleFieldsProps) {
  const { can, values, onChange } = props
  const field = fieldsOf(props)
  const hasRecent = !!(values.recentCount.trim() || values.recentTime)
  const missesMidnight = !useIsSince(2026, 11)

  function rateError() {
    const rate = values.limitRate.trim()
    if (rate && (!/^\d+\/(second|minute|hour|day)$/.test(rate) || Number.parseInt(rate) === 0)) {
      return 'Enter a number per second, minute, hour or day, like 5/minute.'
    }
  }

  return (
    <OptionalFieldset
      legend="Limits and time"
      empty={isBlank(values, [
        'limitRate',
        'limitBurst',
        'recentCount',
        'recentTime',
        'startDate',
        'startTime',
        'stopDate',
        'stopTime',
        'weekdays',
      ])}
    >
      <Stack gap="xs">
        <SimpleGrid {...columns(2)}>
          <TextField
            label="At most"
            placeholder="no limit"
            {...field('limitRate')}
            error={rateError()}
            hint="How many packets the rule matches on average, like 5/minute. The next rules decide about the others."
          />
          <TextField
            label="Burst"
            inputMode="numeric"
            placeholder="5"
            {...field('limitBurst')}
            error={values.limitRate.trim() && numberError(values.limitBurst, 1, 4294967295)}
            hint="How many packets may exceed the limit for a short time. Only used together with it."
          />
          {can.has('recentCount') && (
            <>
              <TextField
                label="Address sends more than"
                inputMode="numeric"
                placeholder="any number"
                {...field('recentCount')}
                error={
                  numberError(values.recentCount, 1, 255) ??
                  (hasRecent && !values.recentCount.trim() && 'Enter a number.')
                }
                hint="Matches only while the same source sends more packets than this, for example to drop them."
              />
              <SelectField
                label="In one"
                options={['second', 'minute', 'hour']}
                empty="Choose one"
                {...field('recentTime')}
                error={hasRecent && !values.recentTime && 'Choose a time.'}
              />
            </>
          )}
        </SimpleGrid>
        <SimpleGrid {...columns(2)}>
          <TextField
            label="Start date"
            placeholder="2026-12-24"
            {...field('startDate')}
            error={dateError(values.startDate)}
            hint="From this day on, in the time zone of the router."
          />
          <TextField
            label="Start time"
            placeholder="08:00"
            {...field('startTime')}
            error={timeError(values.startTime)}
            hint="With a start date, the time on that day. Otherwise every day."
          />
          <TextField
            label="End date"
            placeholder="2026-12-31"
            {...field('stopDate')}
            error={dateError(values.stopDate)}
            hint="Until the end time on this day, or else until it begins."
          />
          <TextField
            label="End time"
            placeholder="18:00"
            {...field('stopTime')}
            error={timeError(values.stopTime)}
            hint={`With an end date, the time on that day. Otherwise every day.${
              missesMidnight ? ' In this version of VyOS, a daily time that goes past midnight never matches: use two rules.' : ''
            }`}
          />
        </SimpleGrid>
        <CheckGroupField
          label="Weekdays"
          options={WEEKDAYS}
          value={weekdaysOf(values.weekdays)}
          onChange={(days) => onChange({ weekdays: days.join(',') })}
          hint="Without a choice, every day."
        />
      </Stack>
    </OptionalFieldset>
  )
}

interface TcpFlags {
  tcpFlags: string[]
  tcpFlagsUnset: string[]
}

export function TcpFlagFields(props: { values: TcpFlags; onChange: (changed: Partial<TcpFlags>) => void }) {
  const { tcpFlags, tcpFlagsUnset } = props.values
  const both = tcpFlags.filter((flag) => tcpFlagsUnset.includes(flag))
  return (
    <>
      <CheckGroupField
        label="TCP flags that are set"
        options={TCP_FLAGS}
        value={tcpFlags}
        onChange={(tcpFlags) => props.onChange({ tcpFlags })}
        hint="Needs the protocol tcp. The first packet of a connection has syn, but not ack."
      />
      <CheckGroupField
        label="TCP flags that are not set"
        options={TCP_FLAGS}
        value={tcpFlagsUnset}
        onChange={(tcpFlagsUnset) => props.onChange({ tcpFlagsUnset })}
        error={both.length > 0 && `Can't be set and not set: ${both.join(', ')}.`}
      />
    </>
  )
}

export function IcmpTcpFields(props: RuleFieldsProps) {
  const { family, can, values } = props
  const field = fieldsOf(props)
  const icmpType = values.icmpType.trim()
  const hasName = values.icmpTypeName.trim() !== ''

  return (
    <OptionalFieldset
      legend="ICMP and TCP flags"
      empty={isBlank(values, [
        ...versionsOf(family).flatMap(({ icmpKeys }) => icmpKeys),
        'tcpFlags',
        'tcpFlagsUnset',
        'tcpMss',
      ])}
    >
      <Stack gap="xs">
        {can.has('icmpTypeName') ? (
          versionsOf(family).map(({ icmp, types, icmpKeys: [name, type, code] }) => (
            <SimpleGrid key={icmp} {...columns(3)}>
              <SuggestField
                label={`${icmp} type`}
                placeholder="any"
                suggestions={types}
                {...field(name)}
                hint="Matches only this kind of message, such as echo-request for a ping."
              />
              <TextField
                label={`${icmp} type number`}
                inputMode="numeric"
                placeholder="any"
                {...field(type)}
                error={
                  numberError(values[type], 0, 255) ??
                  (can.isPolicy && icmpType && hasName && "Can't be combined with a type by name.")
                }
                hint={`For types without a name.${can.isPolicy ? '' : ' VyOS ignores the number and the code if a type is chosen by its name.'}`}
              />
              <TextField
                label={`${icmp} code`}
                inputMode="numeric"
                placeholder="any"
                {...field(code)}
                error={
                  numberError(values[code], 0, 255) ??
                  (can.isPolicy && values.icmpCode.trim() && !icmpType && 'Needs a type number.')
                }
              />
            </SimpleGrid>
          ))
        ) : (
          <SuggestField
            label="ICMPv6 type"
            placeholder="any"
            // Not the names of neighbor discovery: VyOS only takes their numbers here.
            suggestions={ICMP_TYPES.ipv6.filter((type) => !type.startsWith('nd-'))}
            {...field('icmpType')}
            error={/^\d+$/.test(icmpType) && numberError(icmpType, 0, 255)}
            hint="Matches only this kind of message, by name or number, such as echo-request for a ping."
          />
        )}
        <TcpFlagFields {...props} />
        <TextField
          label="TCP segment size (MSS)"
          placeholder="any"
          {...field('tcpMss')}
          error={rangeError(values.tcpMss, 1, 16384)}
          hint="The size that a new TCP connection announces, or a range like 1-500."
        />
      </Stack>
    </OptionalFieldset>
  )
}

export function PacketFields(props: RuleFieldsProps) {
  const { family, can, values, onChange } = props
  const field = fieldsOf(props)
  const onlyIpv4 = family === 'bridge' ? ' Only for IPv4, or together with an IPv6 group.' : ''

  return (
    <OptionalFieldset
      legend={can.has('mark') ? 'Marks and packet properties' : 'Packet properties'}
      empty={isBlank(values, [
        'mark',
        'connectionMark',
        'dscp',
        'dscpExclude',
        'packetLength',
        'packetLengthExclude',
        ...versionsOf(family).flatMap(({ ttlKeys }) => ttlKeys),
        'packetType',
        'laterFragments',
        'noLaterFragments',
      ])}
    >
      <Stack gap="xs">
        <SimpleGrid {...columns(2)}>
          {can.has('mark') && (
            <TextField
              label="Mark"
              placeholder="any"
              {...field('mark')}
              error={rangeError(values.mark, 0, 2147483647, true)}
              hint="A number that an earlier rule gave the packet, or a range. With ! in front, everything but that."
            />
          )}
          {can.has('connectionMark') && (
            <ListField
              label="Connection marks"
              placeholder="any"
              {...field('connectionMark')}
              check={(value) => numberError(value, 0, 2147483647)}
              hint="Numbers that an earlier rule gave the connection."
            />
          )}
          <ListField
            label="DSCP"
            placeholder="any"
            {...field('dscp')}
            check={(value) => rangeError(value, 0, 63)}
            hint={`The priority that the sender gave the packet, from 0 to 63 or as a range. Phones usually use 46.${onlyIpv4}`}
          />
          <ListField
            label="Not DSCP"
            placeholder="none"
            {...field('dscpExclude')}
            check={(value) => rangeError(value, 0, 63)}
          />
          {can.has('packetLength') && (
            <>
              <ListField
                label="Packet length (bytes)"
                placeholder="any"
                {...field('packetLength')}
                check={(value) => rangeError(value, 1, 65535)}
                hint={`Lengths or ranges like 1-100, with all headers.${onlyIpv4}`}
              />
              <ListField
                label="Not packet length"
                placeholder="none"
                {...field('packetLengthExclude')}
                check={(value) => rangeError(value, 1, 65535)}
              />
            </>
          )}
        </SimpleGrid>
        {versionsOf(family).map(({ ttl, ttlKeys: [equal, above, below] }) => (
          <SimpleGrid key={ttl} {...columns(3)}>
            <TextField
              label={ttl}
              inputMode="numeric"
              placeholder="any"
              {...field(equal)}
              error={numberError(values[equal], 0, 255)}
              hint="How many more routers the packet may pass."
            />
            <TextField
              label={`${ttl} above`}
              inputMode="numeric"
              placeholder="any"
              {...field(above)}
              error={numberError(values[above], 0, 255)}
            />
            <TextField
              label={`${ttl} below`}
              inputMode="numeric"
              placeholder="any"
              {...field(below)}
              error={numberError(values[below], 0, 255)}
            />
          </SimpleGrid>
        ))}
        <SimpleGrid {...columns(2)}>
          {can.has('packetType') && <PacketTypeField {...field('packetType')} />}
          {can.has('laterFragments') && (
            <FlagSelectField
              label="Fragments"
              choices={{
                'only later fragments': ['laterFragments'],
                'no later fragments': ['noLaterFragments'],
              }}
              values={values}
              onChange={onChange}
              empty="any"
              hint={`Packets that were too long travel in parts. Only the first one has ports, the later ones don't.${
                family === 'bridge' ? ' Only works while Global Options apply the IPv4 or IPv6 rules to bridged traffic.' : ''
              }`}
            />
          )}
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

export function OtherMatchFields(props: RuleFieldsProps) {
  const { can, values, onChange, submitted } = props
  const field = fieldsOf(props)
  const parts = [(can.has('ipsecIn') || can.has('ipsecOut')) && 'IPsec', can.has('natStatus') && 'NAT'].filter(Boolean)
  if (parts.length === 0) return

  return (
    <OptionalFieldset
      legend={can.has('routeLookup') || can.has('conntrackHelper') ? `${parts.join(', ')} and other matches` : parts.join(' and ')}
      empty={isBlank(values, [
        'ipsecIn',
        'noIpsecIn',
        'ipsecOut',
        'noIpsecOut',
        'natStatus',
        'conntrackHelper',
        'routeLookup',
        'routeType',
      ])}
    >
      <Stack gap="xs">
        <SimpleGrid {...columns(2)}>
          {can.has('ipsecIn') && (
            <FlagSelectField
              label="Came through IPsec"
              choices={{ yes: ['ipsecIn'], no: ['noIpsecIn'] }}
              values={values}
              onChange={onChange}
              empty="any"
              hint={`Whether the packet reached the router through an IPsec tunnel.${
                can.isPolicy || can.isRaw ? '' : " The output ruleset can't jump to a ruleset that uses this."
              }`}
            />
          )}
          {can.has('ipsecOut') && (
            <FlagSelectField
              label="Leaves through IPsec"
              choices={{ yes: ['ipsecOut'], no: ['noIpsecOut'] }}
              values={values}
              onChange={onChange}
              empty="any"
            />
          )}
          {can.has('natStatus') && (
            <SelectField
              label="Translated by NAT"
              options={['destination', 'source']}
              empty="any"
              {...field('natStatus')}
              hint="destination: connections that a destination NAT rule redirected, such as forwarded ports."
            />
          )}
        </SimpleGrid>
        {can.has('conntrackHelper') && (
          <CheckGroupField
            label="Connection helpers"
            options={HELPERS}
            {...field('conntrackHelper')}
            hint="Matches related connections that such a protocol opens, like the data connection of FTP. The helper has to be on under system conntrack."
          />
        )}
        {can.has('routeLookup') && (
          <SimpleGrid {...columns(2)}>
            <SelectField
              label="Look up a route for"
              options={['source-address', 'destination-address']}
              empty="nothing"
              value={values.routeLookup.join(', ')}
              onChange={(lookup) => onChange({ routeLookup: lookup ? [lookup] : [] })}
              error={submitted && values.routeType && values.routeLookup.length === 0 && 'Choose an address.'}
              hint="Matches by what the routing table knows about the address."
            />
            <SuggestField
              label="Route type"
              suggestions={ROUTE_TYPES}
              {...field('routeType')}
              error={
                routeTypeError(values.routeType) ??
                (submitted && values.routeLookup.length > 0 && !values.routeType.trim() && 'Choose a type.')
              }
              hint="local: an address of this router. unicast: any other host. With ! in front, everything but that."
            />
          </SimpleGrid>
        )}
      </Stack>
    </OptionalFieldset>
  )
}

function routeTypeError(input: string) {
  const type = input.trim().replace(/^!/, '')
  if (type && !ROUTE_TYPES.includes(type)) return `Use one of ${ROUTE_TYPES.join(', ')}.`
}

interface GreFieldsProps extends RuleFieldsProps {
  /** Whether the rule has a key now. */
  hasKey: boolean
  keyPath: string[]
}

export function GreFields({ hasKey, keyPath, ...props }: GreFieldsProps) {
  const { values, onChange } = props
  const field = fieldsOf(props)
  const matchesKey = values.greKey === undefined ? hasKey : !!values.greKey

  function keyError() {
    if (values.greKey && numberError(values.greKey, 0, 4294967295)) return numberError(values.greKey, 0, 4294967295)
    if (matchesKey && values.greVersion === 'pptp') return 'PPTP has no key.'
    if (matchesKey && values.greHasNoKey) return "Can't be combined with packets without a key."
    if (matchesKey && !values.greHasChecksum) return 'Also choose whether there is a checksum, usually "no".'
  }

  return (
    <OptionalFieldset legend="GRE" empty={!usesGre(values, hasKey)}>
      <Stack gap="xs">
        <SimpleGrid {...columns(2)}>
          <SelectField
            label="GRE version"
            options={['gre', 'pptp']}
            empty="any"
            {...field('greVersion')}
            hint="pptp is the variant that PPTP connections use."
          />
          <SuggestField
            label="Protocol inside"
            placeholder="any"
            suggestions={['ip', 'ip6', 'arp', '802.1q', '802.1ad', 'gretap']}
            {...field('greInnerProtocol')}
            error={innerProtocolError(values.greInnerProtocol)}
            hint="What the tunnel carries, by name or as an EtherType like 0x0800."
          />
        </SimpleGrid>
        <SecretField
          label="Tunnel key"
          readable
          inputMode="numeric"
          placeholder="any"
          {...field('greKey')}
          isSet={hasKey}
          path={keyPath}
          error={keyError()}
        />
        <SimpleGrid {...columns(3)}>
          <FlagSelectField
            label="Checksum"
            choices={{ yes: ['greHasChecksum'], no: ['greHasChecksum', 'greHasNoChecksum'] }}
            values={values}
            onChange={onChange}
            empty="any"
          />
          <FlagSelectField
            label="Key"
            choices={{ yes: ['greHasKey'], no: ['greHasKey', 'greHasNoKey'] }}
            values={values}
            onChange={onChange}
            empty="any"
          />
          <FlagSelectField
            label="Sequence number"
            choices={{ yes: ['greHasSequence'], no: ['greHasSequence', 'greHasNoSequence'] }}
            values={values}
            onChange={onChange}
            empty="any"
          />
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

function innerProtocolError(input: string) {
  const value = input.trim()
  if (value && !/^(ip|ip6|arp|802\.1q|802\.1ad|gretap|0x[0-9a-f]{1,4})$/i.test(value) && numberError(value, 0, 65535)) {
    return 'Enter a name like ip, or an EtherType like 0x0800.'
  }
}

export function ChangeFields(props: RuleFieldsProps) {
  const { family, can, values } = props
  const field = fieldsOf(props)

  return (
    <OptionalFieldset
      legend="Change matching packets"
      empty={isBlank(values, [
        'setMark',
        'setConnectionMark',
        'setDscp',
        'setTcpMss',
        ...versionsOf(family).map(({ setKey }) => setKey),
      ])}
    >
      <SimpleGrid {...columns(3)}>
        <TextField
          label="Set mark"
          inputMode="numeric"
          placeholder="unchanged"
          {...field('setMark')}
          error={numberError(values.setMark, 1, 2147483647)}
          hint={`A number by which later rules and QoS can recognize the packet. It never leaves the router.${
            can.isPolicy ? ' Has no effect together with a routing table or VRF, because VyOS uses the mark for them.' : ''
          }`}
        />
        {can.has('setConnectionMark') && (
          <TextField
            label="Set connection mark"
            inputMode="numeric"
            placeholder="unchanged"
            {...field('setConnectionMark')}
            error={numberError(values.setConnectionMark, 0, 2147483647)}
            hint="The same for all packets of the connection."
          />
        )}
        <TextField
          label="Set DSCP"
          inputMode="numeric"
          placeholder="unchanged"
          {...field('setDscp')}
          error={numberError(values.setDscp, 0, 63)}
          hint={`The priority for the devices on the way, from 0 to 63.${
            family === 'bridge' ? ' Only for IPv4, or together with an IPv6 group.' : ''
          }`}
        />
        <TextField
          label="Set TCP MSS"
          inputMode="numeric"
          placeholder="unchanged"
          {...field('setTcpMss')}
          error={
            numberError(values.setTcpMss, 500, 1460) ??
            (can.isPolicy &&
              values.setTcpMss.trim() &&
              !values.tcpFlags.includes('syn') &&
              'Needs the TCP flag syn, under ICMP and TCP flags.')
          }
          hint="Lowers the segment size of new TCP connections if large packets get lost on the way."
        />
        {can.has('setTtl') &&
          versionsOf(family).map(({ ttl, setKey }) => (
            <TextField
              key={ttl}
              label={`Set ${ttl.replace('Hop', 'hop')}`}
              inputMode="numeric"
              placeholder="unchanged"
              {...field(setKey)}
              error={numberError(values[setKey], 0, 255)}
            />
          ))}
      </SimpleGrid>
    </OptionalFieldset>
  )
}

/** Logging, and whether the rule is in use. */
export function RuleStateFields(props: RuleFieldsProps) {
  const { can, values } = props
  const field = fieldsOf(props)
  const needsGroup = !values.logGroup.trim() && 'Only possible with a log group.'

  return (
    <Fieldset legend="Options">
      <Stack gap="xs">
        <CheckField
          label="Log matches"
          {...field('log')}
          hint="Writes a line to the firewall log for each matching packet, which can be a lot."
        />
        {values.log && can.has('logLevel') && (
          <OptionalFieldset
            legend="Log options"
            empty={isBlank(values, ['logLevel', 'logGroup', 'logSnapshotLength', 'logQueueThreshold'])}
          >
            <SimpleGrid {...columns(2)}>
              <SelectField label="Log level" options={LOG_LEVELS} empty="Default (warn)" {...field('logLevel')} />
              <TextField
                label="Log group"
                inputMode="numeric"
                placeholder="none"
                {...field('logGroup')}
                error={numberError(values.logGroup, 0, 65535)}
                hint="Hands the packets to a program on the router that listens to this number, instead of the firewall log."
              />
              <TextField
                label="Bytes of each packet"
                inputMode="numeric"
                placeholder="all"
                {...field('logSnapshotLength')}
                error={
                  numberError(values.logSnapshotLength, 0, 9000) ?? (values.logSnapshotLength.trim() && needsGroup)
                }
                hint="How much of a packet the program gets."
              />
              <TextField
                label="Packets at once"
                inputMode="numeric"
                placeholder="1"
                {...field('logQueueThreshold')}
                error={
                  numberError(values.logQueueThreshold, 0, 65535) ?? (values.logQueueThreshold.trim() && needsGroup)
                }
                hint="Collects this many packets before the program gets them."
              />
            </SimpleGrid>
          </OptionalFieldset>
        )}
        {can.has('lastUsed') && (
          <CheckField
            label="Remember the last match"
            {...field('lastUsed')}
            hint='"show firewall detail" on the command line then says when the rule last matched.'
          />
        )}
        <CheckField label="Disable this rule" {...field('disabled')} />
      </Stack>
    </Fieldset>
  )
}
