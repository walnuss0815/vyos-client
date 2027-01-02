import { SimpleGrid, Stack } from '@mantine/core'
import { useDhcpScope } from '../../hooks/useDhcpServer'
import { useInterfaceNamesIn } from '../../hooks/useInterfaceNamesIn'
import { subnetIdError } from '../../lib/dhcpSubnetIds'
import {
  dhcpNameError,
  domainError,
  duidError,
  ipAddressError,
  ipv6Error,
  macError,
  newNameError,
  numberError,
  prefixError,
} from '../../lib/fieldChecks'
import type { HasField } from '../../lib/formFields'
import { ipv6ToInt, isInIpv6Network } from '../../lib/ipv6'
import type { Queued } from '../../lib/queuedRows'
import {
  blankDhcpv6Delegation,
  blankDhcpv6Range,
  blankDhcpv6Reservation,
  type Dhcpv6Delegation,
  type Dhcpv6Range,
  type Dhcpv6Reservation,
  type Dhcpv6Subnet,
  type Dhcpv6SubnetValues,
} from '../../lib/serviceDhcpv6ServerForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import Dhcpv6OptionFields from './Dhcpv6OptionFields'

// The parts of a DHCPv6 network that more than one of its forms have.

interface SubnetFieldsProps {
  subnet: string
  onSubnetChange: (subnet: string) => void
  isNew: boolean
  values: Dhcpv6SubnetValues
  onChange: (values: Partial<Dhcpv6SubnetValues>) => void
  submitted: boolean
  /** The other subnets of all networks. */
  others: Queued<Dhcpv6Subnet>[]
  hasField: HasField
  autoFocus?: boolean
}

interface NetworkInterfaceFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
}

export function NetworkInterfaceField(props: NetworkInterfaceFieldProps) {
  const { names } = useInterfaceNamesIn(useDhcpScope('dhcpv6-server').vrf)
  return (
    <SuggestField
      placeholder="none"
      suggestions={names}
      hint="Where the devices are. Without it, here or for the subnet, only DHCP relays get an answer with addresses."
      {...props}
    />
  )
}

/** Everything of a subnet. */
export function SubnetFields({
  subnet,
  onSubnetChange,
  isNew,
  values,
  onChange,
  submitted,
  others,
  hasField,
  autoFocus,
}: SubnetFieldsProps) {
  const { names: interfaceNames } = useInterfaceNamesIn(useDhcpScope('dhcpv6-server').vrf)
  const { ranges, reservations, delegations, leaseDefault, leaseMinimum, leaseMaximum } = values
  const givesNothing = ranges.length + reservations.length + delegations.length === 0

  function subnetError() {
    if (!isNew || (!submitted && !subnet.trim())) return
    if (!subnet.trim()) return 'Enter a subnet.'
    return prefixError(subnet, true) ?? newNameError(subnet, others)
  }

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Subnet"
          required={isNew}
          locked={!isNew}
          data-autofocus={isNew && autoFocus ? true : undefined}
          placeholder="2001:db8::/64"
          value={subnet}
          onChange={onSubnetChange}
          error={subnetError()}
          hint="At least one subnet of all networks has to be that of an interface."
        />
        <TextField
          label="ID"
          required
          data-autofocus={!isNew && autoFocus ? true : undefined}
          inputMode="numeric"
          value={values.subnetId}
          onChange={(subnetId) => onChange({ subnetId })}
          error={subnetIdError(values.subnetId, others)}
          hint="Leases are stored under this number. With another one, the devices lose their current addresses."
        />
      </SimpleGrid>
      <SuggestField
        label="Interface"
        placeholder="that of the network"
        suggestions={interfaceNames}
        value={values.interface}
        onChange={(value) => onChange({ interface: value })}
        hint="Where the devices are, unless it is set for the whole network. All subnets of a network share one interface: devices on another need a network of their own."
      />
      <EntriesField
        legend="Ranges"
        entryName="range"
        entries={ranges}
        onChange={(ranges) => onChange({ ranges })}
        blank={() => blankDhcpv6Range(ranges)}
        error={submitted && isNew && givesNothing && 'Add a range, a reservation or a prefix to delegate.'}
      >
        {(range, change, isNewRange) => (
          <RangeFields
            range={range}
            change={change}
            isNew={isNewRange || isNew}
            submitted={submitted}
            hasField={hasField}
            ranges={ranges}
            subnet={subnet}
          />
        )}
      </EntriesField>
      <EntriesField
        legend="Reservations"
        entryName="reservation"
        entries={reservations}
        onChange={(reservations) => onChange({ reservations })}
        blank={blankDhcpv6Reservation}
      >
        {(reservation, change, isNew) => (
          <ReservationFields
            reservation={reservation}
            change={change}
            isNew={isNew}
            submitted={submitted}
            hasField={hasField}
            names={reservations.map(({ name }) => name)}
            subnet={subnet}
          />
        )}
      </EntriesField>
      <EntriesField
        legend="Prefix delegation"
        entryName="prefix"
        entries={delegations}
        onChange={(delegations) => onChange({ delegations })}
        blank={blankDhcpv6Delegation}
      >
        {(delegation, change, isNew) => (
          <DelegationFields
            delegation={delegation}
            change={change}
            isNew={isNew}
            submitted={submitted}
            names={delegations.map(({ prefix }) => prefix)}
          />
        )}
      </EntriesField>
      <Dhcpv6OptionFields of="subnet" values={values} onChange={onChange} hasField={hasField} />
      <OptionalFieldset
        legend="Lease times"
        empty={[leaseDefault, leaseMinimum, leaseMaximum].every((text) => !text.trim())}
      >
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <TextField
            label="Default (seconds)"
            inputMode="numeric"
            placeholder="automatic"
            value={leaseDefault}
            onChange={(leaseDefault) => onChange({ leaseDefault })}
            error={numberError(leaseDefault, 1, 4294967295)}
          />
          <TextField
            label="Shortest (seconds)"
            inputMode="numeric"
            placeholder="automatic"
            value={leaseMinimum}
            onChange={(leaseMinimum) => onChange({ leaseMinimum })}
            error={numberError(leaseMinimum, 1, 4294967295)}
          />
          <TextField
            label="Longest (seconds)"
            inputMode="numeric"
            placeholder="automatic"
            value={leaseMaximum}
            onChange={(leaseMaximum) => onChange({ leaseMaximum })}
            error={numberError(leaseMaximum, 1, 4294967295)}
          />
        </SimpleGrid>
      </OptionalFieldset>
    </>
  )
}

interface EntryProps<E> {
  change: (values: Partial<E>) => void
  isNew: boolean
  submitted: boolean
  hasField: HasField
}

interface RangeFieldsProps extends EntryProps<Dhcpv6Range> {
  range: Dhcpv6Range
  ranges: Dhcpv6Range[]
  subnet: string
}

function RangeFields({ range, change, isNew, submitted, hasField, ranges, subnet }: RangeFieldsProps) {
  const [start, stop, prefix] = [range.start.trim(), range.stop.trim(), range.prefix.trim()]
  const isEmpty = !start && !stop && !prefix

  function startError() {
    if (start) return ipAddressError(start, 'IPv6') ?? outsideError(start, subnet)
    if (submitted && (stop || isEmpty)) return 'Enter the first address, or a prefix.'
  }

  function stopError() {
    if (!stop) return submitted && start && 'Enter the last address.'
    const error = ipAddressError(stop, 'IPv6') ?? outsideError(stop, subnet)
    const [first, last] = [ipv6ToInt(start), ipv6ToInt(stop)]
    return error ?? (first !== undefined && last !== undefined && last < first && "Can't be before the first address.")
  }

  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="First address"
        placeholder="2001:db8::100"
        value={range.start}
        onChange={(start) => change({ start })}
        error={startError()}
      />
      <TextField
        label="Last address"
        placeholder="2001:db8::1ff"
        value={range.stop}
        onChange={(stop) => change({ stop })}
        error={stopError()}
      />
      <TextField
        label="Or a prefix"
        className="col-span-full"
        placeholder="2001:db8::1000/116"
        value={range.prefix}
        onChange={(prefix) => change({ prefix })}
        error={prefix && (prefixError(prefix, true) ?? outsideError(prefix.split('/')[0], subnet))}
        hint="All addresses of a smaller network, instead of a first and a last one."
      />
      <EntryNameField
        label="Range name"
        names={ranges.map(({ name }) => name)}
        value={range.name}
        onChange={(name) => change({ name })}
        isNew={isNew}
        submitted={submitted}
        placeholder="1"
        check={dhcpNameError}
      />
      <div className="col-span-full">
        <Dhcpv6OptionFields of="range" values={range} onChange={change} hasField={hasField} />
      </div>
    </SimpleGrid>
  )
}

interface ReservationFieldsProps extends EntryProps<Dhcpv6Reservation> {
  reservation: Dhcpv6Reservation
  names: string[]
  subnet: string
}

export function ReservationFields({
  reservation,
  change,
  isNew,
  submitted,
  hasField,
  names,
  subnet,
}: ReservationFieldsProps) {
  const [mac, duid] = [reservation.mac.trim(), reservation.duid.trim()]

  function deviceError() {
    if (macError(mac)) return macError(mac)
    if (reservation.disabled || !submitted) return
    if (mac && duid) return 'Enter either a MAC address or a DUID.'
    if (!mac && !duid) return 'Enter a MAC address or a DUID.'
  }

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <EntryNameField
          label="Host name"
          names={names}
          value={reservation.name}
          onChange={(name) => change({ name })}
          isNew={isNew}
          submitted={submitted}
          placeholder="printer"
          check={domainError}
        />
        <TextField
          label="MAC address"
          placeholder="02:00:00:12:34:56"
          value={reservation.mac}
          onChange={(mac) => change({ mac })}
          error={deviceError()}
          hint="How the device is recognized: by this or by its DUID."
        />
        <ListField
          label="Addresses"
          className="col-span-full"
          placeholder="2001:db8::10"
          value={reservation.addresses}
          onChange={(addresses) => change({ addresses })}
          check={(value) => ipAddressError(value, 'IPv6') ?? outsideError(value, subnet)}
        />
        <TextField
          label="DUID"
          className="col-span-full"
          placeholder="00:01:00:01:12:34"
          value={reservation.duid}
          onChange={(duid) => change({ duid })}
          error={duidError(duid)}
          hint="The ID that the device chose for DHCPv6. You find it in the network settings of the device."
        />
        <ListField
          label="Delegated prefixes"
          className="col-span-full"
          placeholder="none"
          value={reservation.prefixes}
          onChange={(prefixes) => change({ prefixes })}
          check={(value) => prefixError(value, true)}
          hint="If the device is a router that needs networks of its own."
        />
      </SimpleGrid>
      <Dhcpv6OptionFields of="reservation" values={reservation} onChange={change} hasField={hasField} />
      <CheckField
        label="Disable this reservation"
        value={reservation.disabled}
        onChange={(disabled) => change({ disabled })}
      />
    </Stack>
  )
}

interface DelegationFieldsProps extends Omit<EntryProps<Dhcpv6Delegation>, 'hasField'> {
  delegation: Dhcpv6Delegation
  names: string[]
}

function DelegationFields({ delegation, change, isNew, submitted, names }: DelegationFieldsProps) {
  const { prefix, prefixLength, delegatedLength, excludedPrefix, excludedPrefixLength } = delegation

  /** For an address with its length in a field of its own. */
  function lengthError(address: string, length: string, from: number, to: number) {
    const error = numberError(length, from, to)
    if (error || !length.trim() || ipAddressError(address, 'IPv6') || !address.trim()) return error
    return ipv6Error(`${address.trim()}/${length.trim()}`)
  }

  function delegatedLengthError() {
    if (!delegatedLength.trim()) return submitted && 'Enter a length.'
    if (Number(delegatedLength) < Number(prefixLength)) return `Enter at least ${prefixLength.trim()}.`
    return numberError(delegatedLength, 32, 96)
  }

  function excludedPrefixError() {
    if (!excludedPrefix.trim()) return submitted && excludedPrefixLength.trim() !== '' && 'Enter a prefix.'
    return (
      ipAddressError(excludedPrefix, 'IPv6') ??
      (prefixLength.trim() && !ipAddressError(prefix, 'IPv6')
        ? outsideError(excludedPrefix, `${prefix.trim()}/${prefixLength.trim()}`)
        : undefined)
    )
  }

  function excludedLengthError() {
    if (!excludedPrefixLength.trim()) return submitted && excludedPrefix.trim() !== '' && 'Enter a length.'
    if (Number(excludedPrefixLength) <= Number(delegatedLength)) return `Enter more than ${delegatedLength.trim()}.`
    return lengthError(excludedPrefix, excludedPrefixLength, 33, 128)
  }

  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <EntryNameField
        label="Prefix"
        names={names}
        value={prefix}
        onChange={(prefix) => change({ prefix })}
        isNew={isNew}
        submitted={submitted}
        placeholder="2001:db8:100::"
        check={(value) => ipAddressError(value, 'IPv6')}
        hint="Other routers get a part of it for the networks behind them."
      />
      <TextField
        label="Length"
        required
        inputMode="numeric"
        placeholder="48"
        value={prefixLength}
        onChange={(prefixLength) => change({ prefixLength })}
        error={lengthError(prefix, prefixLength, 32, 64) ?? (submitted && !prefixLength.trim() && 'Enter a length.')}
        hint="Of the whole prefix."
      />
      <TextField
        label="Length for each router"
        required
        inputMode="numeric"
        placeholder="56"
        value={delegatedLength}
        onChange={(delegatedLength) => change({ delegatedLength })}
        error={delegatedLengthError()}
        hint="How big each part is. With 56, a router can have 256 networks."
      />
      <span className="hidden sm:block" />
      <TextField
        label="Except"
        placeholder="none"
        value={excludedPrefix}
        onChange={(excludedPrefix) => change({ excludedPrefix })}
        error={excludedPrefixError()}
        hint="A smaller prefix in it that is not given away."
      />
      <TextField
        label="Length of the exception"
        inputMode="numeric"
        placeholder="none"
        value={excludedPrefixLength}
        onChange={(excludedPrefixLength) => change({ excludedPrefixLength })}
        error={excludedLengthError()}
      />
    </SimpleGrid>
  )
}

/** Not checked before the network itself is right. */
function outsideError(address: string, network: string): string | undefined {
  if (!network.trim() || prefixError(network, true) || isInIpv6Network(address, network)) return
  return `Not in ${network.trim()}.`
}
