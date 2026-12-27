import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { isAddressInDynamicRange } from '../../lib/dhcpPoolUtilization'
import { subnetIdError } from '../../lib/dhcpSubnetIds'
import {
  dhcpNameError,
  domainError,
  duidError,
  ipAddressError,
  macError,
  newNameError,
  numberError,
  prefixError,
} from '../../lib/fieldChecks'
import { ipv4ToInt, isInIpv4Network } from '../../lib/ipv4'
import type { Queued } from '../../lib/queuedRows'
import {
  blankDhcpRange,
  blankDhcpReservation,
  type DhcpOptions,
  type DhcpRange,
  type DhcpReservation,
  type DhcpSubnet,
  type DhcpSubnetValues,
} from '../../lib/serviceDhcpServerForm'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import TextField from '../TextField'

// The parts of a DHCP network that more than one of its forms have.

interface OptionFieldsProps {
  values: DhcpOptions
  onChange: (values: Partial<DhcpOptions>) => void
}

/** What devices are told, for a whole network or a subnet. */
export function OptionFields({ values, onChange }: OptionFieldsProps) {
  return (
    <Fieldset legend="Settings for the devices">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Default router"
          placeholder="none"
          value={values.defaultRouter}
          onChange={(defaultRouter) => onChange({ defaultRouter })}
          error={ipAddressError(values.defaultRouter, 'IPv4')}
          hint="Usually the address of this router in the subnet. Without one, devices only reach their own network."
        />
        <ListField
          label="Name servers"
          placeholder="none"
          value={values.nameServers}
          onChange={(nameServers) => onChange({ nameServers })}
          check={(value) => ipAddressError(value, 'IPv4')}
        />
        <TextField
          label="Domain"
          placeholder="none"
          value={values.domainName}
          onChange={(domainName) => onChange({ domainName })}
          error={domainError(values.domainName)}
          hint="The domain that the devices are in, such as lan.example.com."
        />
        <ListField
          label="Search domains"
          placeholder="none"
          value={values.domainSearch}
          onChange={(domainSearch) => onChange({ domainSearch })}
          check={domainError}
          hint="Devices try short names like nas in these domains."
        />
        <ListField
          label="Time servers"
          placeholder="none"
          value={values.ntpServers}
          onChange={(ntpServers) => onChange({ ntpServers })}
          check={(value) => ipAddressError(value, 'IPv4')}
        />
      </SimpleGrid>
    </Fieldset>
  )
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
  autoFocus,
}: SubnetFieldsProps) {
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
      <SimpleGrid cols={2} spacing="xs">
        <TextField
          label="Subnet"
          required={isNew}
          disabled={!isNew}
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
      <OptionFields values={values} onChange={onChange} />
      <TextField
        label="Lease time (seconds)"
        inputMode="numeric"
        placeholder="86400"
        value={values.lease}
        onChange={(lease) => onChange({ lease })}
        error={numberError(values.lease, 0, 4294967295)}
        hint="How long a device can use its address before it has to ask again."
      />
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
    </>
  )
}

interface RangeFieldsProps {
  range: DhcpRange
  change: (values: Partial<DhcpRange>) => void
  isNew: boolean
  submitted: boolean
  ranges: DhcpRange[]
  subnet: string
}

function RangeFields({ range, change, isNew, submitted, ranges, subnet }: RangeFieldsProps) {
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
          disabled={!isNew}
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
          hint="Without one, the device gets any address from a range."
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
    </Stack>
  )
}

/** Not checked before the network itself is right. */
function outsideError(address: string, network: string): string | undefined {
  if (!address.trim() || !network.trim() || prefixError(network, false) || isInIpv4Network(address, network)) return
  return `Not in ${network.trim()}.`
}
