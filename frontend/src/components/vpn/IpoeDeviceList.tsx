import { Alert, Button, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import {
  blankIpoeDevice,
  crowdedInterfaces,
  ipoeDeviceDeletionPath,
  ipoeDeviceName,
  ipoeDeviceToOps,
  type IpoeDevice,
} from '../../lib/accelInterfaceForm'
import { ipAddressError, macError, newNameError, numberError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import { compareNames, compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import FormDrawer from '../FormDrawer'
import RowAction from '../RowAction'
import Section from '../Section'
import SelectField from '../SelectField'
import TextField from '../TextField'

const columns: Column<IpoeDevice>[] = [
  { label: 'MAC address', render: ({ mac }) => mac, compare: (a, b) => compareStrings(a.mac, b.mac), mono: true },
  {
    label: 'Interface',
    render: ({ interfaceName, vlan }) => (vlan ? `${interfaceName}, VLAN ${vlan}` : interfaceName),
    compare: (a, b) => compareNames(a.interfaceName, b.interfaceName) || Number(a.vlan) - Number(b.vlan),
    mono: true,
  },
  { label: 'Address', render: ({ address }) => address || 'any free one', mono: true },
  {
    label: 'Speed limit',
    render: ({ uploadLimit, downloadLimit }) =>
      (uploadLimit || downloadLimit) && `${uploadLimit || '?'} up, ${downloadLimit || '?'} down (kbit/s)`,
  },
]

interface IpoeDeviceListProps {
  /** Such as "IPoE server". */
  name: string
  devices: Queued<IpoeDevice>[]
  /** The names of the interfaces that the server will listen on. */
  interfaces: string[]
  /** Whether VyOS looks at this list at all. */
  isUsed: boolean
}

/** The devices that an IPoE server lets in. They share a name on each interface, so
 * this can't be an EntryList. */
export default function IpoeDeviceList({ name, devices, interfaces, isUsed }: IpoeDeviceListProps) {
  const [open, setOpen] = useState<{ device?: IpoeDevice }>()
  const kept = keptEntries(devices)
  const crowded = isUsed ? crowdedInterfaces(kept) : []

  return (
    <Section
      title="Devices"
      help="Who gets a connection with the authentication method local. RADIUS has its own list."
      action={<Button onClick={() => setOpen({})}>Add device</Button>}
    >
      {crowded.length > 0 && (
        <Alert color="yellow" py="xs" mb="xs">
          {new Intl.ListFormat('en').format(crowded)} {crowded.length === 1 ? 'has' : 'have'} several devices. VyOS accepts
          that, but only lets one of them in. Give each device a VLAN of its own, or use RADIUS.
        </Alert>
      )}
      <DataTable
        rows={devices}
        rowKey={(device) => device.name}
        columns={columns}
        actions={(device) => {
          const target = `${name} device ${device.mac} on ${device.interfaceName}`
          return (
            <>
              {device.queued !== 'deleted' && (
                <RowAction kind="edit" target={target} onClick={() => setOpen({ device })} />
              )}
              <DeleteAction row={device} path={ipoeDeviceDeletionPath(device, kept)} target={target} />
            </>
          )
        }}
        empty="No devices yet."
      />
      {open && (
        <DeviceForm
          name={name}
          device={open.device}
          devices={devices}
          interfaces={interfaces}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Section>
  )
}

interface DeviceFormProps {
  name: string
  /** undefined = adding a new one. */
  device?: IpoeDevice
  devices: Queued<IpoeDevice>[]
  interfaces: string[]
  onClose: () => void
}

function DeviceForm({ name, device, devices, interfaces, onClose }: DeviceFormProps) {
  const [initial] = useState(
    () => device ?? { ...blankIpoeDevice(), interfaceName: interfaces.length === 1 ? interfaces[0] : '' },
  )
  const [values, setValues] = useState(initial)
  const { interfaceName, mac, vlan, address, uploadLimit, downloadLimit } = values
  const field = fieldOf<IpoeDevice>({ values, update: (key, value) => setValues((v) => ({ ...v, [key]: value })) })
  const isTaken = !!interfaceName && !!mac.trim() && newNameError(ipoeDeviceName(interfaceName, mac), devices)


  return (
    <FormDrawer
      title={device ? `Edit device ${device.mac}` : 'Add device'}
      dirty={JSON.stringify(values) !== JSON.stringify(initial)}
      onSubmit={() =>
        queueChanges(ipoeDeviceToOps(device, values), {
          kind: device ? 'changed' : 'new',
          text: `${name} device ${mac.trim()} on ${interfaceName}`,
        })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="MAC address"
            required={!device}
            disabled={!!device}
            data-autofocus={device ? undefined : true}
            placeholder="02:00:00:12:34:56"
            {...field('mac')}
            error={!device && ((submitted && !mac.trim() && 'Enter a MAC address.') || macError(mac) || isTaken)}
          />
          <SelectField
            label="Interface"
            required={!device}
            disabled={!!device}
            options={interfaces}
            empty="Choose an interface"
            {...field('interfaceName')}
            error={submitted && !interfaceName && 'Choose the interface that the device is connected to.'}
          />
          <TextField
            label="VLAN"
            inputMode="numeric"
            placeholder="none"
            {...field('vlan')}
            error={numberError(vlan, 1, 4094)}
            hint="Needed if the server listens on VLANs of the interface."
          />
          <TextField
            label="Fixed address"
            placeholder="any free one"
            {...field('address')}
            error={ipAddressError(address, 'IPv4')}
          />
          <Fieldset legend="Speed limit">
            <SimpleGrid cols={2} spacing="xs">
              <TextField
                label="Upload (kbit/s)"
                inputMode="numeric"
                placeholder="no limit"
                {...field('uploadLimit')}
                error={numberError(uploadLimit, 1, 4294967295)}
              />
              <TextField
                label="Download (kbit/s)"
                inputMode="numeric"
                placeholder="no limit"
                {...field('downloadLimit')}
                error={numberError(downloadLimit, 1, 4294967295)}
                hint="A limit only counts if both are set."
              />
            </SimpleGrid>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}
