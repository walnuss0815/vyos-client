import { Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  blankConsoleServerDeviceFormValues,
  consoleServerDeviceFormToOps,
  consoleServerDeviceToFormValues,
  type ConsoleServerDeviceFormValues,
} from '../../lib/serviceConsoleServerForm'
import { consoleServerDevicePath, consoleServerPath, parseConsoleServerConfig } from '../../lib/serviceConsoleServerParse'
import { CONSOLE_PARITIES, CONSOLE_SPEEDS, type ConsoleServerDevice } from '../../lib/serviceConsoleServerTypes'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<ConsoleServerDevice>[] = [
  { label: 'Device', render: (device) => device.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Description', render: (device) => device.description },
  { label: 'Alias', render: (device) => device.alias, mono: true },
  { label: 'Line', render: describeLine, mono: true },
  { label: 'SSH port', render: (device) => device.sshPort, mono: true },
]

/** Such as "9600 8N1", as it is usually written. */
function describeLine({ speed, dataBits = '8', parity = 'none', stopBits = '1' }: ConsoleServerDevice) {
  return `${speed ?? '?'} ${dataBits}${parity[0].toUpperCase()}${stopBits}`
}

export default function ConsoleServerPage() {
  const { rows, loaded, isError } = useServiceConfig()
  const devices = rows(
    (service) => parseConsoleServerConfig(child(service, 'console-server')).devices,
    (device) => consoleServerDevicePath(device.name),
  )
  const [form, setForm] = useState<{ device?: ConsoleServerDevice }>()

  /** VyOS keeps the service running without devices, so it goes with the last. */
  function deletePath({ name, queued }: Queued<ConsoleServerDevice>) {
    const isLast = devices.every((other) => other.name === name || other.queued === 'deleted')
    return isLast && queued !== 'new' ? consoleServerPath() : consoleServerDevicePath(name)
  }

  const addButton = <Button onClick={() => setForm({})}>Add console device</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
        <DataTable
          rows={devices}
          rowKey={(device) => device.name}
          columns={columns}
          actions={(device) => {
            const target = `console device ${device.name}`
            return (
              <>
                {device.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ device })} />
                )}
                <DeleteAction row={device} path={deletePath(device)} target={target} />
              </>
            )
          }}
          empty="No console devices yet."
          emptyAction={addButton}
        />
      </LoadState>

      {form && <DeviceForm device={form.device} devices={devices} onClose={() => setForm(undefined)} />}
    </>
  )
}

interface DeviceFormProps {
  /** undefined = adding a new device. */
  device?: ConsoleServerDevice
  devices: Queued<ConsoleServerDevice>[]
  onClose: () => void
}

function DeviceForm({ device, devices, onClose }: DeviceFormProps) {
  const [nameInput, setNameInput] = useState(device?.name ?? '')
  const [values, setValues] = useState(
    device ? consoleServerDeviceToFormValues(device) : blankConsoleServerDeviceFormValues(),
  )

  const name = nameInput.trim()
  const ops = consoleServerDeviceFormToOps(name, device, values)

  function field<K extends keyof ConsoleServerDeviceFormValues>(key: K) {
    return { value: values[key], onChange: (value: string) => setValues((v) => ({ ...v, [key]: value })) }
  }

  function nameError() {
    if (!/^(ttyS\d+|usb\d+b.*p.*)$/.test(name)) return 'Enter a name like ttyS0 or usb0b1.2p1.0.'
    const existing = devices.find((other) => other.name === name)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${name} before you add it again.`
    if (existing) return `${name} already exists. Enter another one.`
  }

  function aliasError() {
    const alias = values.alias.trim()
    if (!/^[-_a-zA-Z0-9.]{0,128}$/.test(alias)) return 'Use only letters, digits, dots, - and _.'
    const other = devices.find((other) => other.alias === alias && other.name !== name && other.queued !== 'deleted')
    if (alias && other) return `Already used by ${other.name}.`
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: device ? 'changed' : 'new',
      text: `console device ${name}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={device ? `Edit console device ${name}` : 'Add console device'}
      dirty={ops.length > 0 || (!device && name !== '')}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Device"
            required={!device}
            data-autofocus={device ? undefined : true}
            locked={!!device}
            placeholder="ttyS0"
            value={nameInput}
            onChange={setNameInput}
            error={!device && (submitted || name) && nameError()}
            hint="Serial ports are called ttyS0, ttyS1 and so on, USB adapters after the place where they are plugged in."
          />
          <TextField
            label="Description"
            data-autofocus={device ? true : undefined}
            {...field('description')}
            error={descriptionError(values.description)}
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Speed"
              required
              options={CONSOLE_SPEEDS}
              empty="Choose a speed"
              {...field('speed')}
              error={submitted && !values.speed && 'Choose a speed.'}
              hint="In baud. Has to match the device at the other end of the cable."
            />
            <SelectField label="Parity" options={CONSOLE_PARITIES} empty="Default (none)" {...field('parity')} />
            <SelectField label="Data bits" options={['7', '8']} empty="Default (8)" {...field('dataBits')} />
            <SelectField label="Stop bits" options={['1', '2']} empty="Default (1)" {...field('stopBits')} />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Alias"
              {...field('alias')}
              error={aliasError()}
              hint="A second name to connect to the console with."
            />
            <TextField
              label="SSH port"
              inputMode="numeric"
              placeholder="no SSH access"
              {...field('sshPort')}
              error={numberError(values.sshPort, 1, 65535)}
              hint="Connecting to the router with SSH on this port opens this console directly."
            />
          </SimpleGrid>
        </Stack>
      )}
    </FormDrawer>
  )
}
