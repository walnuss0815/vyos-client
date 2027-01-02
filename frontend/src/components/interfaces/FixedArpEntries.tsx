import { Badge, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import type { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { descriptionError, ipAddressError, macError } from '../../lib/fieldChecks'
import {
  arpWarning,
  BLANK_ARP_ENTRY,
  fixedArpPath,
  fixedArpToOps,
  type FixedArpEntry,
} from '../../lib/fixedArpForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import FormDrawer from '../FormDrawer'
import RowAction from '../RowAction'
import Section from '../Section'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const columns: Column<FixedArpEntry>[] = [
  {
    label: 'Address',
    render: ({ address }) => address,
    compare: (a, b) => compareNames(a.address, b.address),
    mono: true,
  },
  {
    label: 'Interface',
    render: (entry) => entry.interface,
    compare: (a, b) => compareNames(a.interface, b.interface),
    mono: true,
  },
  { label: 'MAC address', render: ({ mac }) => mac, mono: true },
  { label: 'Description', render: ({ description }) => description },
]

export interface ArpForm {
  /** undefined = adding a new one. */
  entry?: FixedArpEntry
  /** What a new one starts with. */
  suggested?: FixedArpEntry
}

interface FixedArpEntriesProps {
  entries: Queued<FixedArpEntry>[]
  /** Whether the router certainly doesn't use an entry. */
  isMissing: (entry: Queued<FixedArpEntry>) => boolean
  onOpen: (form: ArpForm) => void
}

/** The ARP entries from the configuration. */
export default function FixedArpEntries({ entries, isMissing, onOpen }: FixedArpEntriesProps) {
  const addButton = <Button onClick={() => onOpen({})}>Add fixed ARP entry</Button>

  return (
    <Section
      title="Fixed ARP entries"
      help="Tells the router the MAC address of a device, so that it doesn't have to ask: for Wake-on-LAN from other networks, and for devices that don't answer ARP. VyOS has this only for IPv4."
      action={addButton}
    >
      <DataTable
        rows={entries}
        rowKey={(entry) => `${entry.address} ${entry.interface}`}
        columns={columns}
        badges={(entry) => isMissing(entry) && <Badge color="yellow">Not active</Badge>}
        actions={(entry) => (
          <>
            {entry.queued !== 'deleted' && (
              <RowAction kind="edit" target={targetOf(entry)} onClick={() => onOpen({ entry })} />
            )}
            <DeleteAction row={entry} path={fixedArpPath(entry)} target={targetOf(entry)} />
          </>
        )}
        empty="No fixed ARP entries yet."
        emptyAction={addButton}
      />
    </Section>
  )
}

const targetOf = (entry: FixedArpEntry) => `fixed ARP entry ${entry.address.trim()} on ${entry.interface.trim()}`

interface FixedArpFormProps extends ArpForm {
  entries: Queued<FixedArpEntry>[]
  access: ReturnType<typeof useAccessAddresses>
  onClose: () => void
}

export function FixedArpForm({ entry, suggested = BLANK_ARP_ENTRY, entries, access, onClose }: FixedArpFormProps) {
  const [values, setValues] = useState(entry ?? suggested)
  const interfaceNames = useInterfaceNames()

  const ops = fixedArpToOps(entry, values)
  const field = (key: keyof FixedArpEntry) => ({
    value: values[key],
    onChange: (value: string) => setValues((v) => ({ ...v, [key]: value })),
  })
  const address = values.address.trim()
  const iface = values.interface.trim()

  function addressError(submitted: boolean) {
    if (!address) return submitted && 'Enter an address.'
    const existing = entries.find((other) => other.address === address && other.interface === iface)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${address} before you add it again.`
    if (existing) return `${address} already has a fixed entry on ${iface}.`
    return ipAddressError(address, 'IPv4')
  }

  return (
    <FormDrawer
      title={entry ? `Edit ${targetOf(entry)}` : 'Add fixed ARP entry'}
      dirty={JSON.stringify(values) !== JSON.stringify(entry ?? suggested)}
      danger
      warning={ops.length > 0 && arpWarning(address, access)}
      onSubmit={() => queueChanges(ops, { kind: entry ? 'changed' : 'new', text: targetOf(values) })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Address"
              required={!entry}
              locked={!!entry}
              data-autofocus={entry ? undefined : true}
              placeholder="192.168.1.10"
              {...field('address')}
              error={!entry && addressError(submitted)}
            />
            <SuggestField
              label="Interface"
              required={!entry}
              locked={!!entry}
              placeholder="eth1"
              suggestions={interfaceNames}
              {...field('interface')}
              error={!entry && submitted && !iface && 'Enter an interface.'}
              hint="The one with the network of the device."
            />
          </SimpleGrid>
          <TextField
            label="MAC address"
            required
            data-autofocus={entry ? true : undefined}
            placeholder="02:00:00:12:34:56"
            {...field('mac')}
            error={values.mac.trim() ? macError(values.mac) : submitted && 'Enter a MAC address.'}
            hint="If the device gets another network card, change it here too: until then, nothing reaches the device."
          />
          <TextField
            label="Description"
            placeholder="Desktop, for Wake-on-LAN"
            {...field('description')}
            error={descriptionError(values.description)}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
