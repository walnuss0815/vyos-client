import { SimpleGrid } from '@mantine/core'
import {
  accelInterfacePath,
  accelInterfacesToOps,
  blankAccelInterface,
  vlanRangeError,
  type AccelInterface,
  type AccelServiceKind,
} from '../../lib/accelInterfaceForm'
import { ipAddressError, prefixError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import CheckField from '../CheckField'
import type { Column } from '../DataTable'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'

const nameColumn: Column<AccelInterface> = {
  label: 'Interface',
  render: ({ name }) => name,
  compare: (a, b) => compareNames(a.name, b.name),
  mono: true,
}
const vlanColumn: Column<AccelInterface> = {
  label: 'VLANs',
  render: ({ vlans, combined }) => vlans.length > 0 && `${vlans.join(', ')}${combined ? ' and without a VLAN' : ''}`,
}
const addressColumn: Column<AccelInterface> = {
  label: 'Addresses from',
  render: ({ network, dhcpServer }) => (dhcpServer ? `DHCP server ${dhcpServer}` : network || 'the pools'),
}

interface AccelInterfaceListProps {
  kind: AccelServiceKind
  /** Such as "PPPoE server". */
  name: string
  interfaces: Queued<AccelInterface>[]
  /** What happens to those who are connected if the server restarts for a change. Asks before an interface is deleted. */
  restartWarning?: string
}

/** Where a PPPoE or IPoE server listens. */
export default function AccelInterfaceList({ kind, name, interfaces, restartWarning }: AccelInterfaceListProps) {
  const names = useInterfaceNames()
  return (
    <EntryList
      title="Interfaces"
      noun="interface"
      area={name}
      rows={interfaces}
      path={(entry) => accelInterfacePath(kind, entry)}
      columns={[nameColumn, vlanColumn, ...(kind === 'ipoe' ? [addressColumn] : [])]}
      warning={() => restartWarning}
      form={(entry, onClose) => (
        <EntryDrawer
          noun="interface"
          area={name}
          nameLabel="Interface"
          namePlaceholder="eth1"
          nameSuggestions={names}
          entry={entry}
          blank={blankAccelInterface()}
          rows={interfaces}
          toOps={(before, after) => accelInterfacesToOps(kind, before, after)}
          onClose={onClose}
        >
          {(form) => (
            <>
              {kind === 'ipoe' && <NetworkField {...form} />}
              <VlanFields {...form} kind={kind} />
              {kind === 'ipoe' && <IpoeFields {...form} />}
            </>
          )}
        </EntryDrawer>
      )}
    />
  )
}

type FormProps = FormState<AccelInterface>

/** The simplest way to give the clients of IPoE addresses. */
export function NetworkField({ required, ...form }: FormProps & { required?: boolean }) {
  const { network, vlans } = form.values
  return (
    <TextField
      label="Network for the devices"
      required={required}
      placeholder={required ? '100.64.0.0/24' : 'from the pools'}
      {...fieldOf(form)('network')}
      error={
        (form.submitted && required && !network.trim() && 'Enter a network.') ||
        prefixError(network, false) ||
        (network.trim() !== '' && vlans.length > 0 && 'Not together with VLANs. Use a pool and a gateway address instead.')
      }
      hint="The router takes the first address, and the devices get the others."
    />
  )
}

function VlanFields({ kind, ...form }: FormProps & { kind: AccelServiceKind }) {
  const { vlans, createsVlans, combined } = form.values
  const field = fieldOf(form)
  return (
    <>
      <ListField
        label="VLANs"
        placeholder="none"
        {...field('vlans')}
        check={vlanRangeError}
        hint="Numbers or ranges like 100-199. The server then listens on these VLANs instead of the interface itself."
      />
      {(vlans.length > 0 || createsVlans || combined) && (
        <>
          <CheckField
            label="Create missing VLAN interfaces"
            {...field('createsVlans')}
            error={createsVlans && vlans.length === 0 ? 'Enter the VLANs, or uncheck this.' : undefined}
            hint="As soon as a client uses the VLAN. Without this, the server only listens on VLANs that you have added to the interface."
          />
          {kind === 'pppoe' && (
            <CheckField
              label="Also listen without a VLAN"
              {...field('combined')}
              hint="For clients on the interface itself."
            />
          )}
        </>
      )}
    </>
  )
}

function IpoeFields(form: FormProps) {
  const { mode, sharing, start, dhcpServer, relayAddress, luaFunction } = form.values
  const field = fieldOf(form)
  return (
    <>
      <OptionalFieldset legend="How devices are connected" empty={!mode && !sharing && !start}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SelectField
            label="Distance"
            options={['l2', 'l3']}
            labels={{ l2: 'Same network', l3: 'Behind another router' }}
            empty="Default (same network)"
            {...field('mode')}
          />
          <SelectField
            label="Network"
            options={['shared', 'vlan']}
            labels={{ shared: 'Shared by all devices', vlan: 'One VLAN for each device' }}
            empty="Default (shared)"
            {...field('sharing')}
          />
          <SelectField
            label="Start a session"
            options={['dhcp', 'unclassified-packet', 'auto']}
            labels={{
              dhcp: 'When a device asks with DHCP',
              'unclassified-packet': 'With any packet',
              auto: 'At once, for the interface',
            }}
            empty="Default (DHCP)"
            {...field('start')}
            hint="With any packet also covers devices with a fixed address."
          />
        </SimpleGrid>
      </OptionalFieldset>
      <OptionalFieldset
        legend="Another DHCP server and RADIUS"
        empty={!dhcpServer && !relayAddress && !luaFunction}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Ask DHCP server"
            placeholder="none"
            {...field('dhcpServer')}
            error={ipAddressError(dhcpServer, 'IPv4')}
            hint="It gives out the addresses instead of this router."
          />
          <TextField
            label="Own address for it"
            placeholder="none"
            {...field('relayAddress')}
            error={
              ipAddressError(relayAddress, 'IPv4') ||
              (dhcpServer.trim() && !relayAddress.trim() && 'Enter an address of this router.')
            }
            hint="Tells the DHCP server which network the devices are in (giaddr)."
          />
          <TextField
            label="Lua function"
            placeholder="none"
            {...field('luaFunction')}
            error={
              luaFunction.trim() !== '' && !/^[-\w]+$/.test(luaFunction.trim()) && 'Use only letters, digits, - and _.'
            }
            hint="Makes the user name for RADIUS. It has to be in the Lua file of the settings."
          />
        </SimpleGrid>
      </OptionalFieldset>
    </>
  )
}
