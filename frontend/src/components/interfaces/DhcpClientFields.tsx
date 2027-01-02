import { Alert, Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useIsSince } from '../../hooks/useIsSince'
import { domainError, duidError, ipv4Error, numberError } from '../../lib/fieldChecks'
import { fieldOf, type HasField } from '../../lib/formFields'
import {
  dhcpTextError,
  networksIn,
  nextPart,
  partError,
  partsOf,
  type InterfaceOptions,
  type PrefixNetwork,
  type PrefixRequest,
} from '../../lib/interfaceOptions'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

interface DhcpClientFieldsProps {
  values: InterfaceOptions
  update: (changed: Partial<InterfaceOptions>) => void
  submitted: boolean
  hasField: HasField
  /** PPPoE has no DHCP for IPv4, but can always ask for prefixes. */
  isPppoe?: boolean
}

/** What the router asks the provider for with DHCP and DHCPv6. Only shows
 * what fits the addresses of the interface, and what is set. */
export default function DhcpClientFields({ values, update, submitted, hasField, isPppoe }: DhcpClientFieldsProps) {
  const { addresses, autoconf, prefixRequests } = values
  const needsAutoconf = !useIsSince(2026, 11)
  const field = fieldOf<InterfaceOptions>({ values, update: (key, value) => update({ [key]: value }), hasField })
  const isEmpty = (...keys: (keyof InterfaceOptions)[]) => keys.every((key) => !values[key] || !values[key].toString())

  const dhcp = addresses.includes('dhcp')
  const dhcpv6 = addresses.includes('dhcpv6')
  const noDhcpOptions = isEmpty(
    'dhcpClientId',
    'dhcpVendorClass',
    'dhcpUserClass',
    'dhcpHostName',
    'dhcpRouteDistance',
    'dhcpNoDefaultRoute',
    'dhcpMtu',
    'dhcpReject',
  )
  const noDhcpv6Options = isEmpty(
    'dhcpv6Duid',
    'dhcpv6RapidCommit',
    'dhcpv6Temporary',
    'dhcpv6ParametersOnly',
    'dhcpv6NoDns',
    'dhcpv6NoDomain',
    'dhcpv6NoRelease',
  )
  const hasRequests = prefixRequests.length > 0

  return (
    <>
      {(dhcp || !noDhcpOptions) && (
        <OptionalFieldset legend="DHCP options" empty={noDhcpOptions}>
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Client ID"
                {...field('dhcpClientId')}
                error={dhcpTextError(values.dhcpClientId)}
                hint="Some providers only answer with the ID that they gave you. Text, or bytes like 01:52:54:00."
              />
              <TextField
                label="Vendor class"
                {...field('dhcpVendorClass')}
                error={dhcpTextError(values.dhcpVendorClass)}
                hint="Tells the provider what kind of device this is. Some only answer to the one of their own router."
              />
              <TextField
                label="User class"
                {...field('dhcpUserClass')}
                error={dhcpTextError(values.dhcpUserClass)}
                hint="Another text that a few providers ask for."
              />
              <TextField
                label="Host name"
                placeholder="that of the router"
                {...field('dhcpHostName')}
                error={domainError(values.dhcpHostName)}
                hint="The name that the provider sees."
              />
              <TextField
                label="Distance of the default route"
                inputMode="numeric"
                placeholder="210"
                {...field('dhcpRouteDistance')}
                error={numberError(values.dhcpRouteDistance, 1, 255)}
                hint="With several default routes, the router uses the one with the lowest distance."
              />
              <ListField
                label="Ignore these DHCP servers"
                placeholder="192.168.100.1"
                {...field('dhcpReject')}
                check={ipv4Error}
                hint="Such as a modem that gives out addresses of its own while it has no connection."
              />
            </SimpleGrid>
            <CheckField
              label="No default route"
              {...field('dhcpNoDefaultRoute')}
              hint="The router then doesn't use this connection for the internet by itself."
            />
            <CheckField
              label="Use the provider's MTU"
              {...field('dhcpMtu')}
              hint="Instead of the MTU above, if the provider sends one."
            />
          </Stack>
        </OptionalFieldset>
      )}

      {(dhcpv6 || hasRequests) && !autoconf && (
        <Alert color="yellow" py="xs">
          DHCPv6 gives the router no route to the internet. Most connections also need "Get an address by itself (SLAAC)"
          in the IPv6 options below.
          {isPppoe &&
            needsAutoconf &&
            ' In this version of VyOS, PPPoE has no IPv6 at all without it, and a connection that already exists has to be deleted and added again to get it.'}
        </Alert>
      )}
      {(dhcpv6 || hasRequests || !noDhcpv6Options) && (
        <OptionalFieldset legend="DHCPv6 options" empty={noDhcpv6Options}>
          <Stack gap="xs">
            <TextField
              label="Client ID (DUID)"
              placeholder="automatic"
              {...field('dhcpv6Duid')}
              error={duidError(values.dhcpv6Duid)}
              hint="Some providers know their customers by it. Pairs of digits with colons, like 00:01:ab."
            />
            <CheckField
              label="Accept the first answer"
              {...field('dhcpv6RapidCommit')}
              hint="Connects a bit faster, if the provider supports it (rapid commit)."
            />
            <CheckField
              label="Only get settings, no address"
              {...field('dhcpv6ParametersOnly')}
              // VyOS rejects both together.
              onChange={(on) => update({ dhcpv6ParametersOnly: on, ...(on && { dhcpv6Temporary: false }) })}
              hint="Such as DNS servers, if the address comes from SLAAC."
            />
            <CheckField
              label="Don't ask for a permanent address"
              {...field('dhcpv6Temporary')}
              onChange={(on) => update({ dhcpv6Temporary: on, ...(on && { dhcpv6ParametersOnly: false }) })}
              hint="VyOS calls this option temporary. The current versions then get no address with DHCPv6 at all."
            />
            <CheckField label="Don't use the provider's DNS servers" {...field('dhcpv6NoDns')} />
            <CheckField label="Don't use the provider's domain name" {...field('dhcpv6NoDomain')} />
            <CheckField
              label="Don't give addresses back"
              {...field('dhcpv6NoRelease')}
              hint="The provider isn't told when the router stops using them. Often keeps the same prefix after a restart."
            />
          </Stack>
        </OptionalFieldset>
      )}

      {(isPppoe || dhcp || dhcpv6 || autoconf || hasRequests) && (
        <OptionalFieldset legend="IPv6 for your networks (prefix delegation)" empty={!hasRequests}>
          <PrefixRequestsField
            requests={prefixRequests}
            onChange={(prefixRequests) => update({ prefixRequests })}
            submitted={submitted}
            // VyOS only checks this for the other types.
            needsNetwork={!isPppoe}
          />
        </OptionalFieldset>
      )}
    </>
  )
}

interface PrefixRequestsFieldProps {
  requests: PrefixRequest[]
  onChange: (requests: PrefixRequest[]) => void
  submitted: boolean
  needsNetwork: boolean
}

function PrefixRequestsField({ requests, onChange, submitted, needsNetwork }: PrefixRequestsFieldProps) {
  const interfaces = useInterfaceNames()

  function blankRequest(): PrefixRequest {
    let id = 0
    while (requests.some((request) => Number(request.id) === id)) id++
    return { id: String(id), length: '56', networks: [] }
  }

  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        The provider gives the router a block of addresses, and each of your networks gets a part of it. Devices only use
        it if their network also has{' '}
        <Anchor component={Link} to="/service/router-advert" inherit>
          router advertisements
        </Anchor>{' '}
        with the prefix ::/64.
      </Text>
      <EntriesField legend="Requests" entryName="request" entries={requests} onChange={onChange} blank={blankRequest}>
        {({ id, length, networks }, change, isNew) => (
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <EntryNameField
                label="Number"
                names={requests.map((request) => request.id)}
                value={id}
                onChange={(id) => change({ id })}
                isNew={isNew}
                submitted={submitted}
                placeholder="0"
                check={(id) => (/^\d+$/.test(id) ? undefined : 'Enter a whole number.')}
              />
              <TextField
                label="Prefix length"
                inputMode="numeric"
                placeholder="64"
                value={length}
                onChange={(length) => change({ length })}
                error={numberError(length, 32, 64)}
                hint="How large the block is. Your provider says what you get: often 56, sometimes 48, 60 or 64."
              />
            </SimpleGrid>
            {!numberError(length, 32, 64) && <Room length={length} networks={networks} />}
            <EntriesField
              legend="Your networks"
              entryName="network"
              entries={networks}
              onChange={(networks) => change({ networks })}
              blank={(): PrefixNetwork => ({ name: '', part: nextPart(networks), address: '1' })}
              error={needsNetwork && submitted && networks.length === 0 && 'Add at least one network.'}
            >
              {(network, changeNetwork, isNew) => {
                const index = networks.indexOf(network)
                return (
                  <Stack gap="xs">
                    <SuggestField
                      label="Interface"
                      required={isNew}
                      locked={!isNew}
                      placeholder="eth1"
                      suggestions={interfaces.filter((name) => !networks.some((other) => other.name === name))}
                      value={network.name}
                      onChange={(name) => changeNetwork({ name })}
                      error={isNew && interfaceError(network.name.trim(), networks, interfaces, submitted)}
                    />
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                      <TextField
                        label="Part"
                        inputMode="numeric"
                        placeholder={String(partsOf(networks)[index])}
                        value={network.part}
                        onChange={(part) => changeNetwork({ part })}
                        error={partError(networks, index)}
                        hint="Which network of the block this is. A fixed number keeps it the same."
                      />
                      <TextField
                        label="Router address"
                        inputMode="numeric"
                        placeholder="automatic"
                        value={network.address}
                        onChange={(address) => changeNetwork({ address })}
                        error={/^\d*$/.test(network.address.trim()) ? undefined : 'Enter a whole number.'}
                        hint="The end of the router's own address in this network: 1 for ::1. Otherwise, it comes from the MAC address."
                      />
                    </SimpleGrid>
                  </Stack>
                )
              }}
            </EntriesField>
          </Stack>
        )}
      </EntriesField>
    </Stack>
  )
}

function interfaceError(name: string, networks: PrefixNetwork[], interfaces: string[], submitted: boolean) {
  if (!name) return submitted && 'Enter an interface.'
  if (networks.filter((other) => other.name.trim() === name).length > 1) return 'Already in the list. Enter another one.'
  // VyOS accepts some of these names, but then gets no prefix at all.
  if (submitted && interfaces.length > 0 && !interfaces.includes(name)) return `There is no interface ${name}.`
}

/** What the length of a prefix means, and whether the networks fit in. */
function Room({ length, networks }: { length: string; networks: PrefixNetwork[] }) {
  const room = networksIn(length)
  const prefix = `/${length.trim() || '64'}`
  const tooHigh = partsOf(networks).some((part) => part >= room)
  if (tooHigh) {
    return (
      <Alert color="yellow" py="xs">
        {room === 1
          ? `A ${prefix} is a single network, with part 0. Networks with other parts`
          : `A ${prefix} only has the parts 0 to ${room - 1}. Networks with higher ones`}{' '}
        get a wrong part, unless the provider gives you more than you ask for.
      </Alert>
    )
  }
  return (
    <Text size="xs" c="dimmed">
      {room === 1
        ? `A ${prefix} is a single network, so only one of yours can use it.`
        : `A ${prefix} has room for ${room.toLocaleString('en')} networks, the parts 0 to ${Math.min(room - 1, 65535)}. Each network is a /64.`}
    </Text>
  )
}
