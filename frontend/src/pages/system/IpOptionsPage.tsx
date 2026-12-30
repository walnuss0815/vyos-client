import { Alert, Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import CheckField from '../../components/CheckField'
import CheckGroupField from '../../components/CheckGroupField'
import EntriesField from '../../components/EntriesField'
import EntryNameField from '../../components/EntryNameField'
import Fieldset from '../../components/Fieldset'
import LoadState from '../../components/LoadState'
import RouteMapsField from '../../components/RouteMapsField'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { Columns, OptionGroup } from '../../components/system/OptionGroup'
import { usePolicyNames } from '../../hooks/usePolicyNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { numberError } from '../../lib/fieldChecks'
import { FAMILY_LABELS, FIREWALL_FAMILIES } from '../../lib/firewallTypes'
import { fieldOf, missingError, type FormState } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  FRR_SNMP,
  NEIGHBOR_TABLE_SIZES,
  parseSystemIp,
  SYSTEM_PROTOCOLS,
  systemIpToOps,
  type SystemIpOptions,
} from '../../lib/systemIpForm'

export default function IpOptionsPage() {
  const { node, loaded, isError } = useQueuedConfig('system')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <Text size="sm" c="dimmed" mb="md">
        For the whole router. Most routers don&apos;t need any of these. An interface has more options of its own, and
        so does a VRF.
      </Text>
      <Options options={node(parseSystemIp, ['system'])} />
    </LoadState>
  )
}

function Options({ options }: { options: QueuedNode<SystemIpOptions> }) {
  return (
    <SettingsForm<SystemIpOptions>
      target="IP options"
      long
      saved={options}
      committed={options.committed}
      toOps={systemIpToOps}
    >
      {(form) => (
        <Stack gap="sm">
          <MultipathFields {...form} />
          <NeighborFields {...form} />
          <ForwardingFields {...form} />
          <MssFields {...form} />
          <RouteFields {...form} />
          <FrrFields {...form} />
        </Stack>
      )}
    </SettingsForm>
  )
}

type Form = FormState<SystemIpOptions>

function MultipathFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  return (
    <Fieldset legend="Several routes to the same destination">
      <Stack gap="xs">
        <CheckField
          label="Share IPv4 connections by address and port"
          {...field('hashPorts')}
          hint="The router spreads traffic over routes that are equally good. Normally, all traffic between two addresses takes the same one. With this, each connection can take another one."
        />
        <CheckField label="Share IPv6 connections by address and port" {...field('hashPortsIpv6')} />
        <CheckField
          label="Skip next hops that don't answer (IPv4)"
          {...field('skipUnreachable')}
          hint="Leaves out a next hop while the router doesn't find it in its network, as long as another one is left."
        />
      </Stack>
    </Fieldset>
  )
}

function NeighborFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const size = (label: string, key: 'arpTableSize' | 'neighborTableSize', hint?: string) => (
    <SelectField label={label} options={NEIGHBOR_TABLE_SIZES} empty="Default (8192)" {...field(key)} hint={hint} />
  )
  return (
    <Fieldset legend="Devices in the networks of the router">
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          {size(
            'IPv4 devices at most (ARP table)',
            'arpTableSize',
            'How many devices the router can know at the same time. With more, it no longer reaches some of them. Only for very big networks.',
          )}
          {size('IPv6 devices at most (neighbor table)', 'neighborTableSize')}
        </SimpleGrid>
        <CheckField
          label="Stop IPv6 on an interface if its address is taken"
          {...field('strictDad')}
          hint="Strict duplicate address detection: if another device has the same link-local address, the router doesn't use IPv6 there at all. An interface returns to its own setting when it changes and at each start, so better set it there."
        />
      </Stack>
    </Fieldset>
  )
}

function ForwardingFields({ values, update }: Form) {
  const off = FIREWALL_FAMILIES.filter((family) => values[family].noForwarding)
  return (
    <OptionGroup legend="Forwarding" values={[off]}>
      {FIREWALL_FAMILIES.map((family) => (
        <CheckField
          key={family}
          label={`Don't forward ${FAMILY_LABELS[family]}`}
          value={values[family].noForwarding}
          onChange={(noForwarding) => update(family, { ...values[family], noForwarding })}
        />
      ))}
      {off.length > 0 && (
        <Alert color="red" py="xs">
          The router then stops being a router for {off.map((family) => FAMILY_LABELS[family]).join(' and ')}: it
          passes nothing on between its networks, so devices behind it lose the internet, and VPNs and containers with a
          network of their own stop working. If this app runs in such a container, you lose access to it. Use Safe apply
          for the commit.
        </Alert>
      )}
    </OptionGroup>
  )
}

function MssFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { mssProbing, mssBase, mssFloor } = values
  return (
    <OptionGroup legend="TCP connections of the router itself" values={[mssProbing, mssBase, mssFloor]}>
      <Text size="xs" c="dimmed">
        If big packets get lost on the way without a message, connections start and then hang. The router can try
        smaller ones for its own connections, such as downloads. For devices behind it, set the MSS of the interface.
      </Text>
      <Columns>
        <SelectField
          label="Try smaller packets"
          options={['on-icmp-black-hole', 'force']}
          labels={{ 'on-icmp-black-hole': 'when packets get lost', force: 'always' }}
          empty="Default (never)"
          {...field('mssProbing')}
        />
        <TextField
          label="Start with (bytes)"
          inputMode="numeric"
          placeholder="1024"
          {...field('mssBase')}
          error={numberError(mssBase, 48, 1460)}
        />
        <TextField
          label="Smallest size (bytes)"
          inputMode="numeric"
          placeholder="48"
          {...field('mssFloor')}
          error={numberError(mssFloor, 48, 1460)}
        />
      </Columns>
    </OptionGroup>
  )
}

function RouteFields({ values, update, submitted }: Form) {
  const routeMaps = usePolicyNames()('route-map')
  const { ipv4, ipv6, importTables } = values
  return (
    <OptionGroup
      legend="Routes from routing protocols and other tables"
      values={[ipv4.noDefaultNextHop, ipv6.noDefaultNextHop, ipv4.protocols, ipv6.protocols, importTables]}
    >
      {FIREWALL_FAMILIES.map((family) => (
        <Stack key={family} gap="xs">
          <CheckField
            label={`${FAMILY_LABELS[family]}: don't look for next hops through the default route`}
            value={values[family].noDefaultNextHop}
            onChange={(noDefaultNextHop) => update(family, { ...values[family], noDefaultNextHop })}
            hint="A route whose next hop only the default route leads to is then not used. For routing protocols such as BGP."
          />
          <RouteMapsField
            legend={`${FAMILY_LABELS[family]} route maps`}
            entryName={`${FAMILY_LABELS[family]} route map`}
            options={SYSTEM_PROTOCOLS[family]}
            entries={values[family].protocols}
            onChange={(protocols) => update(family, { ...values[family], protocols })}
            submitted={submitted}
            hint="Decides which of these routes the router really uses, and can change them. Routes that it leaves out, also static ones, stop working."
          />
        </Stack>
      ))}
      <EntriesField
        legend="Routing tables to copy into the main one (IPv4)"
        entryName="routing table"
        entries={importTables}
        onChange={(importTables) => update('importTables', importTables)}
        blank={() => ({ table: '', distance: '', routeMap: '' })}
      >
        {(entry, change, isNew) => (
          <Columns>
            <EntryNameField
              label="Table"
              names={importTables.map(({ table }) => table)}
              value={entry.table}
              onChange={(table) => change({ table })}
              isNew={isNew}
              submitted={submitted}
              placeholder="100"
              check={(table) => numberError(table, 1, 252)}
              hint="The number of a table from Protocols > Static Routes."
            />
            <TextField
              label="Distance"
              inputMode="numeric"
              placeholder="15"
              value={entry.distance}
              onChange={(distance) => change({ distance })}
              error={numberError(entry.distance, 1, 255)}
              hint="Of several routes to the same destination, the one with the lowest distance is used."
            />
            <SuggestField
              label="Route map"
              placeholder="all routes"
              suggestions={routeMaps}
              value={entry.routeMap}
              onChange={(routeMap) => change({ routeMap })}
              error={missingError(entry.routeMap.trim(), routeMaps, 'route map')}
            />
          </Columns>
        )}
      </EntriesField>
    </OptionGroup>
  )
}

function FrrFields({ values, update, hasField }: Form) {
  const field = fieldOf({ values, update, hasField })
  const { frrProfile, frrDescriptors, frrTimeout, frrBmp, frrIrdp, frrSnmp } = values
  return (
    <OptionGroup
      legend="Routing service (FRR)"
      values={[frrProfile, frrDescriptors, frrTimeout, frrBmp, frrIrdp, frrSnmp]}
    >
      <Text size="xs" c="dimmed">
        These options only work after a restart of the router, see{' '}
        <Anchor component={Link} to="/system/power" inherit>
          Power
        </Anchor>
        . Save the configuration before.
      </Text>
      <Columns>
        <SelectField
          label="Defaults for"
          options={['traditional', 'datacenter']}
          labels={{ traditional: 'usual networks', datacenter: 'data centers' }}
          empty="Default (usual networks)"
          {...field('frrProfile')}
          hint="Data centers have shorter times, so that protocols such as BGP notice a failure sooner."
        />
        <TextField
          label="Open files for each process"
          inputMode="numeric"
          placeholder="1024"
          {...field('frrDescriptors')}
          error={numberError(frrDescriptors, 1024, 8192)}
          hint="Each BGP neighbor needs one. More only for hundreds of neighbors."
        />
        <TextField
          label="Restart a process after (seconds)"
          inputMode="numeric"
          placeholder="90"
          {...field('frrTimeout')}
          error={numberError(frrTimeout, 60, 600)}
          hint="If it doesn't answer for this long."
        />
      </Columns>
      <CheckGroupField
        label="Answer SNMP requests about"
        options={Object.keys(FRR_SNMP)}
        labels={FRR_SNMP}
        {...field('frrSnmp')}
        hint="For a monitoring that reads the state of the routing with SNMP. Needs the SNMP service too."
      />
      <CheckField
        label="Load the BGP Monitoring Protocol (BMP)"
        {...field('frrBmp')}
        hint="BGP needs it before it can report its routes to a monitoring station."
      />
      <CheckField
        label="Load ICMP router discovery (IRDP)"
        {...field('frrIrdp')}
        hint="An old way to tell devices their router. Hardly any device uses it."
      />
    </OptionGroup>
  )
}
