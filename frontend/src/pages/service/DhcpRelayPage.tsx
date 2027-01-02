import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import EntriesField from '../../components/EntriesField'
import InterfaceField from '../../components/InterfaceField'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  DHCP_RELAY_PACKET_MODES,
  dhcpRelayPath,
  dhcpRelayToOps,
  dhcpv6RelayPath,
  dhcpv6RelayToOps,
  type DhcpRelayConfig,
  type DhcpRelayValues,
  type Dhcpv6RelayConfig,
  type Dhcpv6RelayValues,
} from '../../lib/serviceDhcpRelayForm'

const NAME = 'DHCP relay'
const NAME_V6 = 'DHCPv6 relay'

export default function DhcpRelayPage() {
  const { dhcpRelay, dhcpv6Relay, loaded, isError } = useServiceConfig()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <Stack gap="xl">
        <ServiceSwitch
          name={NAME}
          path={dhcpRelayPath()}
          service={dhcpRelay}
          start={(onClose) => <RelayForm config={dhcpRelay} onClose={onClose} />}
        >
          <RelayForm config={dhcpRelay} />
        </ServiceSwitch>
        <ServiceSwitch
          name={NAME_V6}
          path={dhcpv6RelayPath()}
          service={dhcpv6Relay}
          start={(onClose) => <Dhcpv6RelayForm config={dhcpv6Relay} onClose={onClose} />}
        >
          <Dhcpv6RelayForm config={dhcpv6Relay} />
        </ServiceSwitch>
      </Stack>
    </LoadState>
  )
}

function RelayForm({ config, onClose }: { config: QueuedNode<DhcpRelayConfig>; onClose?: () => void }) {
  const interfaceNames = useInterfaceNames()

  function interfacesError(own: string[], both: string[]) {
    if (both.length > 0) return own.length > 0 && "Can't be combined with the interfaces for both directions."
    // While it is paused, VyOS accepts it unfinished.
    return own.length === 0 && !config.disabled && 'Enter at least one interface.'
  }

  return (
    <SettingsForm<DhcpRelayValues>
      target={NAME}
      saved={config}
      committed={config.committed}
      toOps={dhcpRelayToOps}
      onClose={onClose}
    >
      {({ values, update, submitted }) => {
        const field = <K extends keyof DhcpRelayValues>(key: K) => ({
          value: values[key],
          onChange: (value: DhcpRelayValues[K]) => update(key, value),
        })
        const { interfaces, listenInterfaces, upstreamInterfaces } = values
        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <ListField
                label="Listen interfaces"
                required={interfaces.length === 0}
                placeholder="eth1"
                suggestions={interfaceNames}
                {...field('listenInterfaces')}
                error={submitted && interfacesError(listenInterfaces, interfaces)}
                hint="Where the devices are that ask for an address."
              />
              <ListField
                label="Upstream interfaces"
                required={interfaces.length === 0}
                placeholder="eth0"
                suggestions={interfaceNames}
                {...field('upstreamInterfaces')}
                error={submitted && interfacesError(upstreamInterfaces, interfaces)}
                hint="Where the DHCP servers are."
              />
              {(interfaces.length > 0 || config.interfaces.length > 0) && (
                <ListField
                  label="Interfaces for both directions"
                  suggestions={interfaceNames}
                  {...field('interfaces')}
                  hint="VyOS is going to drop this option. Use the two fields above instead."
                />
              )}
              <ListField
                label="DHCP servers"
                required
                placeholder="192.0.2.10"
                {...field('servers')}
                check={(value) => ipAddressError(value, 'IPv4')}
                error={submitted && !config.disabled && values.servers.length === 0 && 'Enter at least one server.'}
              />
            </SimpleGrid>
            <Fieldset legend="Limits">
              <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                <TextField
                  label="Hops"
                  inputMode="numeric"
                  placeholder="10"
                  {...field('hopCount')}
                  error={numberError(values.hopCount, 1, 255)}
                  hint="Requests that already passed this many relays are dropped."
                />
                <TextField
                  label="Packet size (bytes)"
                  inputMode="numeric"
                  placeholder="576"
                  {...field('maxSize')}
                  error={numberError(values.maxSize, 64, 1400)}
                  hint="The largest packet that is sent to a server."
                />
                <SelectField
                  label="Requests of other relays"
                  options={DHCP_RELAY_PACKET_MODES}
                  empty="Default (forward)"
                  {...field('packetMode')}
                  hint="Another relay notes in the request where it came from. forward keeps that, append adds to it, replace overwrites it, and discard drops the request."
                />
              </SimpleGrid>
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

function Dhcpv6RelayForm({ config, onClose }: { config: QueuedNode<Dhcpv6RelayConfig>; onClose?: () => void }) {
  return (
    <SettingsForm<Dhcpv6RelayValues>
      target={NAME_V6}
      saved={config}
      committed={config.committed}
      toOps={dhcpv6RelayToOps}
      onClose={onClose}
    >
      {({ values, update, submitted }) => {
        const { listenInterfaces, upstreamInterfaces } = values
        const isIncomplete = (list: unknown[]) => submitted && !config.disabled && list.length === 0
        return (
          <Stack gap="sm">
            <EntriesField
              legend="Listen interfaces"
              entryName="listen interface"
              entries={listenInterfaces}
              onChange={(value) => update('listenInterfaces', value)}
              blank={() => ({ name: '', address: '' })}
              error={isIncomplete(listenInterfaces) && 'Add the interface where the devices are.'}
            >
              {(entry, change, isNew) => (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <EntryInterfaceField
                    names={listenInterfaces.map(({ name }) => name)}
                    value={entry.name}
                    onChange={(name) => change({ name })}
                    isNew={isNew}
                    submitted={submitted}
                    placeholder="eth1"
                    hint="Needs an IPv6 address that is not link-local."
                  />
                  <TextField
                    label="Address"
                    placeholder="automatic"
                    value={entry.address}
                    onChange={(address) => change({ address })}
                    error={ipAddressError(entry.address, 'IPv6')}
                    hint="Which address of the interface to listen on."
                  />
                </SimpleGrid>
              )}
            </EntriesField>
            <EntriesField
              legend="Upstream interfaces"
              entryName="upstream interface"
              entries={upstreamInterfaces}
              onChange={(value) => update('upstreamInterfaces', value)}
              blank={() => ({ name: '', addresses: [] })}
              error={isIncomplete(upstreamInterfaces) && 'Add the interface where the servers are.'}
            >
              {(entry, change, isNew) => (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <EntryInterfaceField
                    names={upstreamInterfaces.map(({ name }) => name)}
                    value={entry.name}
                    onChange={(name) => change({ name })}
                    isNew={isNew}
                    submitted={submitted}
                    placeholder="eth0"
                  />
                  <ListField
                    label="DHCPv6 servers"
                    required
                    placeholder="fe80::10"
                    value={entry.addresses}
                    onChange={(addresses) => change({ addresses })}
                    check={(value) => ipAddressError(value, 'IPv6')}
                    error={isIncomplete(entry.addresses) && 'Enter at least one server.'}
                    hint="If the server runs VyOS, enter its link-local address (fe80::…): it doesn't answer on its global ones. With the group ff02::1:2, the relay forwards each request several times."
                  />
                </SimpleGrid>
              )}
            </EntriesField>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Hops"
                inputMode="numeric"
                placeholder="10"
                value={values.maxHopCount}
                onChange={(value) => update('maxHopCount', value)}
                error={numberError(values.maxHopCount, 1, 255)}
                hint="Requests that already passed this many relays are dropped."
              />
            </SimpleGrid>
            <CheckField
              label="Tell the server the interface"
              value={values.useInterfaceId}
              onChange={(value) => update('useInterfaceId', value)}
              hint="So that it can choose an address that fits the network of the device."
            />
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

interface EntryInterfaceFieldProps {
  names: string[]
  value: string
  onChange: (name: string) => void
  isNew: boolean
  submitted: boolean
  placeholder: string
  hint?: string
}

function EntryInterfaceField({ names, value, isNew, submitted, ...props }: EntryInterfaceFieldProps) {
  const name = value.trim()
  const isTwice = names.filter((other) => other.trim() === name).length > 1
  return (
    <InterfaceField
      label="Interface"
      required={isNew}
      locked={!isNew}
      value={value}
      error={isNew && (name ? isTwice && 'Already in the list. Enter another one.' : submitted && 'Enter an interface.')}
      {...props}
    />
  )
}
