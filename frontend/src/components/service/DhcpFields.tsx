import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useDhcpScope } from '../../hooks/useDhcpServer'
import { useDhcpServerParts } from '../../hooks/useDhcpServerParts'
import { useIsSince } from '../../hooks/useIsSince'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { dhcpAccessWarning } from '../../lib/dhcpAccess'
import { dhcpClassPath } from '../../lib/dhcpClassForm'
import { BLANK_DNS_UPDATE, type DnsUpdateValues } from '../../lib/dhcpDnsUpdateForm'
import { isAddressInDynamicRange } from '../../lib/dhcpPoolUtilization'
import { subnetIdError } from '../../lib/dhcpSubnetIds'
import {
  descriptionError,
  dhcpNameError,
  domainError,
  duidError,
  ipAddressError,
  macError,
  newNameError,
  numberError,
  prefixError,
} from '../../lib/fieldChecks'
import { ipv4ToInt, isInIpv4Network, isIpv4InRange } from '../../lib/ipv4'
import type { Queued } from '../../lib/queuedRows'
import {
  blankDhcpRange,
  blankDhcpReservation,
  type DhcpRange,
  type DhcpReservation,
  type DhcpSubnet,
  type DhcpSubnetValues,
} from '../../lib/serviceDhcpServerForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'
import DhcpOptionFields from './DhcpOptionFields'
import DnsUpdateFields from './DnsUpdateFields'

// The parts of a DHCP network that more than one of its forms have.

interface OwnDnsUpdateFieldsProps {
  values: DnsUpdateValues
  onChange: (values: Partial<DnsUpdateValues>) => void
  /** See DnsUpdateFields. */
  inherited: string
}

/** The DNS updates of a network or subnet, if the server sends any. */
export function OwnDnsUpdateFields(props: OwnDnsUpdateFieldsProps) {
  const { dnsUpdates } = useDhcpServerParts()
  const empty = (Object.keys(BLANK_DNS_UPDATE) as (keyof DnsUpdateValues)[]).every((key) => !props.values[key])
  if (!dnsUpdates && empty) return null
  return (
    <OptionalFieldset legend="DNS updates" empty={empty}>
      {!dnsUpdates && (
        <Alert color="yellow" py="xs" mb="xs">
          DNS updates are off for the whole server, so this does nothing.
        </Alert>
      )}
      <DnsUpdateFields {...props} />
    </OptionalFieldset>
  )
}

interface ClassFieldProps {
  value: string
  onChange: (name: string) => void
  hint: string
}

/** Only shows if there are any client classes. */
function ClassField(props: ClassFieldProps) {
  const { classNames } = useDhcpServerParts()
  const { base } = useDhcpScope()
  const { has } = useRouterOptions()
  if (!has(dhcpClassPath(base, 'any')) || (classNames.length === 0 && !props.value)) return null
  return <SelectField label="Only for the client class" options={classNames} empty="all devices" {...props} />
}

interface SubnetFieldsProps {
  subnet: string
  onSubnetChange: (subnet: string) => void
  isNew: boolean
  values: DhcpSubnetValues
  onChange: (values: Partial<DhcpSubnetValues>) => void
  submitted: boolean
  /** The other subnets of all networks. */
  others: Queued<DhcpSubnet>[]
  /** Whether the subnet gives addresses on the router now. Without it, disabling changes nothing. */
  isServing?: boolean
  autoFocus?: boolean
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
  isServing,
  autoFocus,
}: SubnetFieldsProps) {
  const access = useAccessAddresses()
  const accessWarning = dhcpAccessWarning(access.client, subnet.trim() ? [subnet.trim()] : [])
  const { ranges, reservations } = values
  const givesNothing = ranges.length + reservations.length === 0
  // VyOS only accepts such a subnet while the server is paused.
  const [gaveNothing] = useState(givesNothing)

  function subnetError() {
    if (!isNew || (!submitted && !subnet.trim())) return
    if (!subnet.trim()) return 'Enter a subnet.'
    const error = prefixError(subnet, false) ?? newNameError(subnet, others)
    if (error) return error
    const overlapping = others.find(
      ({ name, queued }) => queued !== 'deleted' && (isInIpv4Network(name, subnet) || isInIpv4Network(subnet, name)),
    )
    if (overlapping) return `Overlaps with ${overlapping.name}.`
  }

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Subnet"
          required={isNew}
          locked={!isNew}
          data-autofocus={isNew && autoFocus ? true : undefined}
          placeholder="192.0.2.0/24"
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
      <TextField
        label="Description"
        value={values.description}
        onChange={(description) => onChange({ description })}
        error={descriptionError(values.description)}
      />
      <EntriesField
        legend="Ranges"
        entryName="range"
        entries={ranges}
        onChange={(ranges) => onChange({ ranges })}
        blank={() => blankDhcpRange(ranges)}
        error={submitted && givesNothing && !gaveNothing && 'Add a range or a reservation.'}
      >
        {(range, change, isNewRange) => (
          <RangeFields
            range={range}
            change={change}
            isNew={isNewRange || isNew}
            submitted={submitted}
            ranges={ranges}
            subnet={subnet}
            excludes={values.excludes}
          />
        )}
      </EntriesField>
      <ListField
        label="Excluded addresses"
        placeholder="none"
        value={values.excludes}
        onChange={(excludes) => onChange({ excludes })}
        check={(value) => ipAddressError(value, 'IPv4') ?? outsideError(value, subnet)}
        hint="Addresses in a range that no device gets, for example because they are used already."
      />
      <TextField
        label="Lease time (seconds)"
        inputMode="numeric"
        placeholder="86400"
        value={values.lease}
        onChange={(lease) => onChange({ lease })}
        error={numberError(values.lease, 0, 4294967295)}
        hint="How long a device can use its address before it has to ask again."
      />
      <DhcpOptionFields of="subnet" values={values} onChange={onChange} submitted={submitted} />
      <OwnDnsUpdateFields values={values} onChange={onChange} inherited="as for the network" />
      <EntriesField
        legend="Reservations"
        entryName="reservation"
        entries={reservations}
        onChange={(reservations) => onChange({ reservations })}
        blank={blankDhcpReservation}
      >
        {(reservation, change, isNew) => (
          <ReservationFields
            reservation={reservation}
            change={change}
            isNew={isNew}
            submitted={submitted}
            others={reservations.filter((other) => other !== reservation)}
            subnet={{ ...values, name: subnet }}
          />
        )}
      </EntriesField>
      <ClassField
        value={values.clientClass}
        onChange={(clientClass) => onChange({ clientClass })}
        hint="All other devices get no address from this subnet."
      />
      <Stack gap="xs">
        <PingCheckField value={values.pingCheck} onChange={(pingCheck) => onChange({ pingCheck })} />
        <CheckField
          label="Recognize devices only by their MAC address"
          value={values.ignoreClientId}
          onChange={(ignoreClientId) => onChange({ ignoreClientId })}
          hint="Ignores the client ID that devices send. Helps if copies of a virtual machine get the same address, or if a device gets another address in each of its systems."
        />
        <CheckField
          label="Disable this subnet"
          value={values.disabled}
          onChange={(disabled) => onChange({ disabled })}
        />
        {values.disabled && isServing && !access.isLoading && accessWarning && (
          <Alert color="red" py="xs">
            {accessWarning}
          </Alert>
        )}
      </Stack>
    </>
  )
}

export function PingCheckField(props: { value: boolean; onChange: (value: boolean) => void }) {
  const works = useIsSince(2026, 2)
  return (
    <CheckField
      label="Check that an address is free"
      {...props}
      hint={`Pings an address before a device gets it, which takes a moment.${works ? '' : " This version of VyOS accepts this, but doesn't do it."}`}
    />
  )
}

interface RangeFieldsProps {
  range: DhcpRange
  change: (values: Partial<DhcpRange>) => void
  isNew: boolean
  submitted: boolean
  ranges: DhcpRange[]
  subnet: string
  excludes: string[]
}

function RangeFields({ range, change, isNew, submitted, ranges, subnet, excludes }: RangeFieldsProps) {
  const { start, stop } = range
  const [first, last] = [ipv4ToInt(start), ipv4ToInt(stop)]

  function startError() {
    if (!start.trim()) return submitted && 'Enter the first address.'
    return ipAddressError(start, 'IPv4') ?? outsideError(start, subnet)
  }

  function stopError() {
    if (!stop.trim()) return submitted && 'Enter the last address.'
    const error = ipAddressError(stop, 'IPv4') ?? outsideError(stop, subnet)
    if (error || first === undefined || last === undefined) return error
    if (last < first) return "Can't be before the first address."
    const overlapping = ranges.find((other) => {
      const [otherFirst, otherLast] = [ipv4ToInt(other.start), ipv4ToInt(other.stop)]
      if (other === range || otherFirst === undefined || otherLast === undefined) return false
      return first <= otherLast && otherFirst <= last
    })
    if (overlapping) return `Overlaps with range ${overlapping.name}.`
  }

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <TextField
          label="First address"
          required
          placeholder="192.0.2.100"
          value={start}
          onChange={(start) => change({ start })}
          error={startError()}
        />
        <TextField
          label="Last address"
          required
          placeholder="192.0.2.199"
          value={stop}
          onChange={(stop) => change({ stop })}
          error={stopError()}
        />
        <EntryNameField
          label="Range name"
          names={ranges.map(({ name }) => name)}
          value={range.name}
          onChange={(name) => change({ name })}
          isNew={isNew}
          submitted={submitted}
          placeholder="0"
          check={dhcpNameError}
        />
      </SimpleGrid>
      <ClassField
        value={range.clientClass}
        onChange={(clientClass) => change({ clientClass })}
        hint="All other devices only get addresses from other ranges."
      />
      {range.clientClass && excludes.some((address) => isIpv4InRange(address, start, stop)) && (
        <Alert color="yellow" py="xs">
          VyOS ignores the client class of a range with excluded addresses, so all devices get addresses from it. Split the
          range around them instead.
        </Alert>
      )}
      <DhcpOptionFields of="range" values={range} onChange={change} submitted={submitted} />
    </Stack>
  )
}

interface ReservationFieldsProps {
  reservation: DhcpReservation
  change: (values: Partial<DhcpReservation>) => void
  isNew: boolean
  submitted: boolean
  /** The other reservations of the subnet. */
  others: Queued<DhcpReservation>[]
  subnet: Pick<DhcpSubnet, 'name' | 'ranges' | 'excludes'>
  autoFocus?: boolean
}

export function ReservationFields({
  reservation,
  change,
  isNew,
  submitted,
  others,
  subnet,
  autoFocus,
}: ReservationFieldsProps) {
  const [name, mac, duid, address] = [reservation.name, reservation.mac, reservation.duid, reservation.address].map(
    (text) => text.trim(),
  )

  function nameError() {
    if (!name) return submitted && 'Enter a name.'
    return isNew && (newNameError(name, others) ?? domainError(name))
  }

  /** VyOS allows each address and device only once. */
  function takenError(key: 'address' | 'mac' | 'duid') {
    const value = reservation[key].trim().toLowerCase()
    if (!value || reservation.disabled) return
    const other = others.find(
      (other) => other.queued !== 'deleted' && !other.disabled && other[key].trim().toLowerCase() === value,
    )
    if (other) return `Already used by ${other.name.trim() || 'another reservation'}.`
  }

  function deviceError() {
    const error = macError(mac) ?? takenError('mac')
    if (error || !submitted) return error
    if (mac && duid) return 'Enter either a MAC address or a DUID.'
    if (!mac && !duid) return 'Enter a MAC address or a DUID.'
  }

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Host name"
          required={isNew}
          locked={!isNew}
          data-autofocus={isNew && autoFocus ? true : undefined}
          placeholder="printer"
          value={reservation.name}
          onChange={(name) => change({ name })}
          error={nameError()}
        />
        <TextField
          label="Address"
          data-autofocus={!isNew && autoFocus ? true : undefined}
          placeholder="any"
          value={reservation.address}
          onChange={(address) => change({ address })}
          error={ipAddressError(address, 'IPv4') ?? (outsideError(address, subnet.name) || takenError('address'))}
          hint="Without one, the device gets any address from a range. It uses a new one after it renews its lease: reconnect it to speed that up."
        />
        <TextField
          label="MAC address"
          placeholder="02:00:00:12:34:56"
          value={reservation.mac}
          onChange={(mac) => change({ mac })}
          error={deviceError()}
          hint="How the device is recognized: by this or by its DUID."
        />
        <TextField
          label="DUID"
          placeholder="00:01:00:01:12:34"
          value={reservation.duid}
          onChange={(duid) => change({ duid })}
          error={duidError(duid) ?? takenError('duid')}
          hint="An ID that some devices send instead of their MAC address."
        />
      </SimpleGrid>
      {isAddressInDynamicRange(address, subnet) && (
        <Alert color="yellow" py="xs">
          {address} is in a range, so another device may already use it. Choose an address outside of the ranges, or
          exclude it.
        </Alert>
      )}
      <TextField
        label="Description"
        value={reservation.description}
        onChange={(description) => change({ description })}
        error={descriptionError(reservation.description)}
      />
      <DhcpOptionFields of="reservation" values={reservation} onChange={change} submitted={submitted} />
      <CheckField
        label="Disable this reservation"
        value={reservation.disabled}
        onChange={(disabled) => change({ disabled })}
        hint="The device then gets any address from a range, like others."
      />
    </Stack>
  )
}

/** Not checked before the network itself is right. */
function outsideError(address: string, network: string): string | undefined {
  if (!address.trim() || !network.trim() || prefixError(network, false) || isInIpv4Network(address, network)) return
  return `Not in ${network.trim()}.`
}
