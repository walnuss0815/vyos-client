import { SimpleGrid, Stack } from '@mantine/core'
import { ipAddressError, prefixError } from '../../lib/fieldChecks'
import {
  blankRouterAdvertPrefix,
  lifetimeError,
  preferredLifetimeError,
  type RouterAdvertValues,
} from '../../lib/serviceRouterAdvertForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import TextField from '../TextField'

// The parts that both the drawer and the page of an interface have.

export interface RouterAdvertFieldsProps {
  values: RouterAdvertValues
  update: <K extends keyof RouterAdvertValues>(key: K, value: RouterAdvertValues[K]) => void
  submitted: boolean
}

export function PrefixesField({ values, update, submitted }: RouterAdvertFieldsProps) {
  return (
    <EntriesField
      legend="Prefixes"
      entryName="prefix"
      entries={values.prefixes}
      onChange={(prefixes) => update('prefixes', prefixes)}
      blank={blankRouterAdvertPrefix}
    >
      {(entry, change, isNew) => (
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <EntryNameField
              label="Prefix"
              names={values.prefixes.map(({ prefix }) => prefix)}
              value={entry.prefix}
              onChange={(prefix) => change({ prefix })}
              isNew={isNew}
              submitted={submitted}
              placeholder="2001:db8::/64"
              check={(value) => prefixError(value, true)}
              hint="With ::/64, the prefixes of the interface's own addresses are used."
            />
            <TextField
              label="Valid for (seconds)"
              placeholder="2592000"
              value={entry.validLifetime}
              onChange={(validLifetime) => change({ validLifetime })}
              error={lifetimeError(entry.validLifetime)}
              hint="Or infinity. Afterwards, devices drop their address from this prefix."
            />
            <TextField
              label="Preferred for (seconds)"
              placeholder="14400"
              value={entry.preferredLifetime}
              onChange={(preferredLifetime) => change({ preferredLifetime })}
              error={
                lifetimeError(entry.preferredLifetime) ??
                (lifetimeError(entry.validLifetime) ? undefined : preferredLifetimeError(entry))
              }
              hint="Or infinity. Afterwards, devices use the address only for connections that are already open."
            />
            {(entry.prefix.trim() === '::/64' || entry.baseInterface) && (
              <InterfaceField
                label="Addresses of"
                placeholder="this interface"
                value={entry.baseInterface}
                onChange={(baseInterface) => change({ baseInterface })}
                error={entry.baseInterface.trim() && entry.prefix.trim() !== '::/64' && 'Only possible for ::/64.'}
                hint="Takes the prefixes from another interface. Older versions of VyOS don't have this option."
              />
            )}
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <CheckField
              label="No automatic addresses"
              value={entry.noAutonomous}
              onChange={(noAutonomous) => change({ noAutonomous })}
              hint="Devices don't choose an address in this prefix themselves, for example because they get one with DHCPv6."
            />
            <CheckField
              label="Not in this network"
              value={entry.noOnLink}
              onChange={(noOnLink) => change({ noOnLink })}
              hint="Devices send packets for this prefix to the router instead of directly to each other."
            />
            <CheckField
              label="Withdraw when the router stops"
              value={entry.deprecate}
              onChange={(deprecate) => change({ deprecate })}
              hint="Tells devices not to use the prefix any more, once more before the service ends."
            />
            <CheckField
              label="Count down the times"
              value={entry.decrement}
              onChange={(decrement) => change({ decrement })}
              hint="For prefixes from the provider that end at a certain time."
            />
          </SimpleGrid>
        </Stack>
      )}
    </EntriesField>
  )
}

export function NameServersField({ values, update }: RouterAdvertFieldsProps) {
  return (
    <ListField
      label="Name servers"
      placeholder="none"
      value={values.nameServers}
      onChange={(value) => update('nameServers', value)}
      check={(value) => ipAddressError(value, 'IPv6')}
      error={values.nameServers.length > 3 && 'VyOS allows at most three.'}
      hint="Addresses of up to three DNS servers for the devices."
    />
  )
}

export function Dhcpv6Fields({ values, update }: RouterAdvertFieldsProps) {
  return (
    <>
      <CheckField
        label="Get addresses with DHCPv6"
        value={values.managed}
        onChange={(value) => update('managed', value)}
        hint="Needs a DHCPv6 server in this network. Devices also choose addresses themselves, unless you turn that off for the prefix."
      />
      <CheckField
        label="Get other settings with DHCPv6"
        value={values.otherConfig}
        onChange={(value) => update('otherConfig', value)}
        hint="Such as name servers, for devices that choose their address themselves."
      />
    </>
  )
}
