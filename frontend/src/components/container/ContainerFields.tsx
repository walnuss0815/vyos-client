import { Checkbox, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import {
  blankDevice,
  blankNameValue,
  blankPort,
  blankTmpfs,
  blankVolume,
  isSecretName,
  type ContainerFormValues,
  type NameValueFormValues,
} from '../../lib/containerForm'
import {
  CONTAINER_PORT_PROTOCOLS,
  CONTAINER_VOLUME_MODES,
  CONTAINER_VOLUME_PROPAGATIONS,
  type ContainerNetwork,
} from '../../lib/containerTypes'
import { ipAddressError, numberError, portError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import EntriesField from '../EntriesField'
import ListField from '../ListField'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'

// The parts of a container that both its drawer and its page have, and the
// other lists of the page.

export interface ContainerFieldsProps {
  values: ContainerFormValues
  update: <K extends keyof ContainerFormValues>(key: K, value: ContainerFormValues[K]) => void
  submitted: boolean
}

interface EntryNameFieldProps {
  names: string[]
  value: string
  onChange: (name: string) => void
  isNew: boolean
  submitted: boolean
  placeholder: string
  /** What is wrong with a name that isn't empty. */
  check?: (name: string) => string | false
}

/** The name of an entry in a list of the container. */
function EntryNameField({ names, value, isNew, submitted, check, ...props }: EntryNameFieldProps) {
  const name = value.trim()
  const isTwice = names.filter((other) => other.trim() === name).length > 1
  return (
    <TextField
      label="Name"
      required={isNew}
      disabled={!isNew}
      value={value}
      error={name ? isTwice ? 'Already in the list.' : isNew && check?.(name) : submitted && 'Enter a name.'}
      {...props}
    />
  )
}

export function NetworkFields({
  values,
  update,
  submitted,
  networks,
  children,
}: ContainerFieldsProps & {
  networks: Queued<ContainerNetwork>[]
  /** More fields of the group. */
  children?: React.ReactNode
}) {
  const { allowHostNetworks: shared, network, addresses } = values
  const names = networks.filter((other) => other.queued !== 'deleted').map((other) => other.name)
  const isIpv6 = (address: string) => address.includes(':')

  function networkError() {
    if (shared) return
    if (!network) {
      return (
        submitted &&
        (names.length > 0
          ? "Choose a network, or share the router's network."
          : "There is no network yet. Add one on the Networks tab, or share the router's network.")
      )
    }
    return !names.includes(network) && 'This network does not exist. Choose another one.'
  }

  return (
    <Fieldset legend="Network">
      <Stack gap="xs">
        <Checkbox
          label="Share the router's network"
          description="Not isolated: the container can use every interface of the router, and reach services that only the router itself can reach."
          checked={shared}
          onChange={(e) => update('allowHostNetworks', e.target.checked)}
        />
        <SimpleGrid cols={2} spacing="xs">
          <SelectField
            label="Network"
            required={!shared}
            disabled={shared}
            options={names}
            empty={shared ? 'Shared with router' : 'Choose a network'}
            value={shared ? '' : network}
            onChange={(value) => update('network', value)}
            error={networkError()}
          />
          <ListField
            label="Fixed addresses"
            disabled={shared}
            placeholder="automatic"
            value={shared ? [] : addresses}
            onChange={(value) => update('addresses', value)}
            check={ipAddressError}
            error={
              !shared &&
              (addresses.filter(isIpv6).length > 1 || addresses.filter((address) => !isIpv6(address)).length > 1) &&
              'Enter at most one IPv4 and one IPv6 address.'
            }
            hint="From the prefix of the network. Its first address is reserved."
          />
        </SimpleGrid>
        {children}
      </Stack>
    </Fieldset>
  )
}

export function PortsField({ values, update, submitted }: ContainerFieldsProps) {
  return (
    <EntriesField
      legend="Published ports"
      entryName="port"
      entries={values.ports}
      onChange={(ports) => update('ports', ports)}
      blank={blankPort}
    >
      {(port, updatePort, isNew) => (
        <Stack gap="xs">
          <SimpleGrid cols={2} spacing="xs">
            <EntryNameField
              names={values.ports.map(({ id }) => id)}
              value={port.id}
              onChange={(id) => updatePort({ id })}
              isNew={isNew}
              submitted={submitted}
              placeholder="http"
            />
            <SelectField
              label="Protocol"
              options={CONTAINER_PORT_PROTOCOLS}
              empty="Default (tcp)"
              value={port.protocol}
              onChange={(protocol) => updatePort({ protocol })}
            />
            <TextField
              label="Port on the router"
              required
              placeholder="8080"
              value={port.source}
              onChange={(source) => updatePort({ source })}
              error={portError(port.source) ?? (submitted && !port.source.trim() && 'Enter a port.')}
            />
            <TextField
              label="Port in the container"
              required
              placeholder="80"
              value={port.destination}
              onChange={(destination) => updatePort({ destination })}
              error={portError(port.destination) ?? (submitted && !port.destination.trim() && 'Enter a port.')}
            />
          </SimpleGrid>
          <ListField
            label="Listen addresses"
            placeholder="all"
            value={port.listenAddresses}
            onChange={(listenAddresses) => updatePort({ listenAddresses })}
            // A link-local address can name its interface: fe80::1%eth0.
            check={(address) => ipAddressError(address.replace(/%.*/, ''))}
            hint="Addresses of the router. Without any, the port is open on all of them, also on the one facing the internet."
          />
        </Stack>
      )}
    </EntriesField>
  )
}

export function VolumesField({ values, update, submitted }: ContainerFieldsProps) {
  return (
    <EntriesField
      legend="Volumes"
      entryName="volume"
      entries={values.volumes}
      onChange={(volumes) => update('volumes', volumes)}
      blank={blankVolume}
    >
      {(volume, updateVolume, isNew) => {
        const source = volume.source.trim()
        return (
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <EntryNameField
                names={values.volumes.map(({ id }) => id)}
                value={volume.id}
                onChange={(id) => updateVolume({ id })}
                isNew={isNew}
                submitted={submitted}
                placeholder="data"
              />
              <SelectField
                label="Access"
                options={CONTAINER_VOLUME_MODES}
                empty="Default (rw)"
                value={volume.mode}
                onChange={(mode) => updateVolume({ mode })}
                hint="With ro, the container can only read."
              />
            </SimpleGrid>
            <TextField
              label="Path on the router"
              required
              placeholder="/config/my-app/data"
              value={volume.source}
              onChange={(value) => updateVolume({ source: value })}
              error={submitted && !source && 'Enter a path.'}
              description={
                source.startsWith('/') && !/^\/config(\/|$)/.test(source)
                  ? 'Only what is below /config survives an upgrade of VyOS.'
                  : undefined
              }
              hint="Has to exist already. Only what is below /config survives an upgrade of VyOS."
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Path in the container"
                required
                placeholder="/data"
                value={volume.destination}
                onChange={(destination) => updateVolume({ destination })}
                error={submitted && !volume.destination.trim() && 'Enter a path.'}
              />
              <SelectField
                label="Propagation"
                options={CONTAINER_VOLUME_PROPAGATIONS}
                empty="Default (rprivate)"
                value={volume.propagation}
                onChange={(propagation) => updateVolume({ propagation })}
                hint="Whether something mounted below the path later is also visible on the other side: with shared in both directions, with slave only from the router to the container."
              />
            </SimpleGrid>
          </Stack>
        )
      }}
    </EntriesField>
  )
}

export function TmpfsField({ values, update, submitted }: ContainerFieldsProps) {
  return (
    <EntriesField
      legend="Temporary directories in memory (tmpfs)"
      entryName="directory"
      entries={values.tmpfs}
      onChange={(tmpfs) => update('tmpfs', tmpfs)}
      blank={blankTmpfs}
    >
      {(entry, updateEntry, isNew) => (
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <EntryNameField
            names={values.tmpfs.map(({ id }) => id)}
            value={entry.id}
            onChange={(id) => updateEntry({ id })}
            isNew={isNew}
            submitted={submitted}
            placeholder="cache"
          />
          <TextField
            label="Path in the container"
            required
            placeholder="/var/cache"
            value={entry.destination}
            onChange={(destination) => updateEntry({ destination })}
            error={submitted && !entry.destination.trim() && 'Enter a path.'}
            hint="Fast, but empty again after every restart of the container."
          />
          <TextField
            label="Size in MB"
            required
            inputMode="numeric"
            placeholder="64"
            value={entry.size}
            onChange={(size) => updateEntry({ size })}
            error={numberError(entry.size, 1, 65535) ?? (submitted && !entry.size.trim() && 'Enter a size.')}
            hint="At most half of the router's memory."
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}

export function DevicesField({ values, update, submitted }: ContainerFieldsProps) {
  return (
    <EntriesField
      legend="Devices"
      entryName="device"
      entries={values.devices}
      onChange={(devices) => update('devices', devices)}
      blank={blankDevice}
    >
      {(device, updateDevice, isNew) => (
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <EntryNameField
            names={values.devices.map(({ id }) => id)}
            value={device.id}
            onChange={(id) => updateDevice({ id })}
            isNew={isNew}
            submitted={submitted}
            placeholder="tun"
          />
          <TextField
            label="Device on the router"
            required
            placeholder="/dev/net/tun"
            value={device.source}
            onChange={(source) => updateDevice({ source })}
            error={submitted && !device.source.trim() && 'Enter a device.'}
          />
          <TextField
            label="Device in the container"
            required
            placeholder="/dev/net/tun"
            value={device.destination}
            onChange={(destination) => updateDevice({ destination })}
            error={submitted && !device.destination.trim() && 'Enter a device.'}
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}

interface NameValuesFieldProps {
  legend: string
  /** What one entry is, such as "variable". */
  entryName: string
  entries: NameValueFormValues[]
  onChange: (entries: NameValueFormValues[]) => void
  submitted: boolean
  /** The full config path of the list. */
  path: string[]
  /** An example of an entry. */
  example: { name: string; value: string }
  /** What is wrong with a name that isn't empty. */
  checkName?: (name: string) => string | false
}

function NameValuesField({ legend, entryName, entries, onChange, submitted, path, example, checkName }: NameValuesFieldProps) {
  function valueError(value: string, isKept: boolean) {
    if (value.includes("'")) return "Can't contain a single quote (')."
    return submitted && !value.trim() && !isKept && 'Enter a value.'
  }

  return (
    <EntriesField legend={legend} entryName={entryName} entries={entries} onChange={onChange} blank={blankNameValue}>
      {({ name, value }, updateEntry, isNew) => {
        const isSecret = isSecretName(name)
        return (
          <SimpleGrid cols={2} spacing="xs">
            <EntryNameField
              names={entries.map((entry) => entry.name)}
              value={name}
              onChange={(next) => updateEntry({ name: next })}
              isNew={isNew}
              submitted={submitted}
              placeholder={example.name}
              check={checkName}
            />
            {isSecret ? (
              <SecretField
                label="Value"
                required
                value={value}
                onChange={(next) => updateEntry({ value: next })}
                isSet={!isNew}
                path={[...path, name.trim(), 'value']}
                revealable
                error={valueError(value ?? '', !isNew)}
              />
            ) : (
              <TextField
                label="Value"
                required
                placeholder={example.value}
                value={value ?? ''}
                onChange={(next) => updateEntry({ value: next })}
                error={valueError(value ?? '', false)}
              />
            )}
          </SimpleGrid>
        )
      }}
    </EntriesField>
  )
}

export function EnvironmentField({ values, update, submitted, path }: ContainerFieldsProps & { path: string[] }) {
  return (
    <NameValuesField
      legend="Environment variables"
      entryName="variable"
      entries={values.environment}
      onChange={(environment) => update('environment', environment)}
      submitted={submitted}
      path={[...path, 'environment']}
      example={{ name: 'TZ', value: 'Europe/Berlin' }}
      checkName={(name) => !/^[-_a-zA-Z0-9]+$/.test(name) && 'Use only letters, digits, - and _.'}
    />
  )
}

export function LabelsField({ values, update, submitted, path }: ContainerFieldsProps & { path: string[] }) {
  return (
    <NameValuesField
      legend="Labels"
      entryName="label"
      entries={values.labels}
      onChange={(labels) => update('labels', labels)}
      submitted={submitted}
      path={[...path, 'label']}
      example={{ name: 'com.example.team', value: 'network' }}
      checkName={(name) =>
        !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(name) &&
        'Use only small letters, digits, dots and -, with a letter or digit at both ends.'
      }
    />
  )
}

export function SysctlField({ values, update, submitted, path }: ContainerFieldsProps & { path: string[] }) {
  return (
    <NameValuesField
      legend="Kernel parameters (sysctl)"
      entryName="parameter"
      entries={values.sysctl}
      onChange={(sysctl) => update('sysctl', sysctl)}
      submitted={submitted}
      path={[...path, 'sysctl', 'parameter']}
      example={{ name: 'net.core.somaxconn', value: '1024' }}
      checkName={(name) =>
        values.allowHostNetworks &&
        name.startsWith('net.') &&
        "Not possible while the container shares the router's network."
      }
    />
  )
}
