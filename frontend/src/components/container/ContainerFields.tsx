import { Alert, Checkbox, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import {
  blankDevice,
  blankPort,
  blankTmpfs,
  blankVolume,
  type ContainerFormValues,
} from '../../lib/containerForm'
import {
  CONTAINER_PORT_PROTOCOLS,
  CONTAINER_VOLUME_MODES,
  CONTAINER_VOLUME_PROPAGATIONS,
  type ContainerNetwork,
} from '../../lib/containerTypes'
import { ipAddressError, listenAddressError, numberError, onePerFamilyError, portError } from '../../lib/fieldChecks'
import type { FormState } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import NameValuesField from '../NameValuesField'
import SelectField from '../SelectField'
import TextField from '../TextField'

// The parts of a container that both its drawer and its page have, and the
// other lists of the page.

export type ContainerFieldsProps = FormState<ContainerFormValues>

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
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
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
            error={!shared && onePerFamilyError(addresses)}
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
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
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
            check={listenAddressError}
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
            <div>
              <TextField
                label="Path on the router"
                required
                placeholder="/config/my-app/data"
                value={volume.source}
                onChange={(value) => updateVolume({ source: value })}
                error={submitted && !source && 'Enter a path.'}
                hint="Has to exist already."
              />
              {source.startsWith('/') && !/^\/config(\/|$)/.test(source) && (
                <Alert color="yellow" mt="xs" py="xs">
                  Only what is below /config survives an upgrade of VyOS.
                </Alert>
              )}
            </div>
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

export function TmpfsField({ values, update, submitted, hasField }: ContainerFieldsProps) {
  return (
    <EntriesField
      legend="Temporary directories in memory (tmpfs)"
      entryName="directory"
      entries={values.tmpfs}
      onChange={(tmpfs) => update('tmpfs', tmpfs)}
      blank={blankTmpfs}
    >
      {(entry, updateEntry, isNew) => (
        <Stack gap="xs">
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
          <CheckField
            label="Belongs to the user of the container"
            value={entry.chown}
            onChange={(chown) => updateEntry({ chown })}
            hidden={!hasField(entry, 'chown')}
            hint="Otherwise it can belong to root, and a container that runs as another user can't write to it."
          />
        </Stack>
      )}
    </EntriesField>
  )
}

export function DevicesField({ values, update, submitted }: ContainerFieldsProps) {
  return (
    <EntriesField
      legend="Devices"
      help="A device gives the container direct access to hardware of the router."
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
