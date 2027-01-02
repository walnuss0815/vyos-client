import { Badge, Button, Checkbox, Fieldset, Group, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import FormDrawer from '../../components/FormDrawer'
import InfoTooltip from '../../components/InfoTooltip'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import RowAction from '../../components/RowAction'
import SecretField from '../../components/SecretField'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { containerRegistryPath, parseContainerRegistries } from '../../lib/containerParse'
import {
  blankContainerRegistryFormValues,
  containerRegistryFormToOps,
  containerRegistryToFormValues,
  type ContainerRegistryFormValues,
} from '../../lib/containerRegistryForm'
import type { ContainerRegistry } from '../../lib/containerTypes'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<ContainerRegistry>[] = [
  { label: 'Name', render: (registry) => registry.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'User', render: (registry) => registry.username, mono: true },
  { label: 'Password', render: (registry) => registry.hasPassword && 'set' },
  { label: 'Mirror', render: describeMirror, mono: true },
]

function describeMirror({ mirror }: ContainerRegistry) {
  if (!mirror) return
  const { hostName, address, port, path } = mirror
  return `${hostName ?? address ?? '?'}${port ? `:${port}` : ''}${path ?? ''}`
}

export default function RegistriesPage() {
  const { rows, loaded, isError } = useQueuedConfig('container')
  const registries = rows(parseContainerRegistries, (registry) => containerRegistryPath(registry.name))
  const [form, setForm] = useState<{ registry?: ContainerRegistry }>()

  const addButton = <Button onClick={() => setForm({})}>Add registry</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load container configuration.">
        <DataTable
          rows={registries}
          rowKey={(registry) => registry.name}
          columns={columns}
          badges={(registry) => (
            <>
              {registry.disabled && <Badge color="gray">Disabled</Badge>}
              {registry.insecure && <Badge color="yellow">Insecure</Badge>}
            </>
          )}
          actions={(registry) => {
            const target = `registry ${registry.name}`
            return (
              <>
                {registry.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ registry })} />
                )}
                <DisableAction row={registry} path={containerRegistryPath(registry.name)} target={target} />
                <DeleteAction row={registry} path={containerRegistryPath(registry.name)} target={target} />
              </>
            )
          }}
          empty="No registries yet. Without any, docker.io and quay.io are used."
          emptyAction={addButton}
        />
      </LoadState>

      {form && <RegistryForm registry={form.registry} registries={registries} onClose={() => setForm(undefined)} />}
    </>
  )
}

interface RegistryFormProps {
  /** undefined = adding a new registry. */
  registry?: ContainerRegistry
  registries: Queued<ContainerRegistry>[]
  onClose: () => void
}

function RegistryForm({ registry, registries, onClose }: RegistryFormProps) {
  const [nameInput, setNameInput] = useState(registry?.name ?? '')
  const [values, setValues] = useState(
    registry ? containerRegistryToFormValues(registry) : blankContainerRegistryFormValues(),
  )

  const name = nameInput.trim()
  const ops = containerRegistryFormToOps(name, registry, values)

  const { username, password, mirrorAddress, mirrorHostName, mirrorPort, mirrorPath } = values
  const willHavePassword = password === undefined ? !!registry?.hasPassword : password !== null
  const mirrorParts = [mirrorAddress, mirrorHostName, mirrorPort, mirrorPath]

  function field<K extends keyof ContainerRegistryFormValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: ContainerRegistryFormValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function nameError() {
    if (!name) return 'Enter a name.'
    const existing = registries.find((other) => other.name === name)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${name} before you add it again.`
    if (existing) return `${name} already exists. Enter another one.`
  }

  function mirrorAddressError(submitted: boolean) {
    if (mirrorAddress.trim() && mirrorHostName.trim()) return 'Enter an address or a host name, not both.'
    if (submitted && mirrorParts.some((part) => part.trim()) && !mirrorAddress.trim() && !mirrorHostName.trim()) {
      return 'Enter an address or a host name.'
    }
    // A link-local address can name its interface: fe80::1%eth0.
    return ipAddressError(mirrorAddress.replace(/%.*/, ''))
  }

  return (
    <FormDrawer
      title={registry ? `Edit registry ${name}` : 'Add registry'}
      dirty={registry ? ops.length > 0 : name !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: registry ? 'changed' : 'new', text: `registry ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!registry}
            data-autofocus={registry ? undefined : true}
            locked={!!registry}
            placeholder="registry.example.com"
            value={nameInput}
            onChange={setNameInput}
            error={!registry && (submitted || name) && nameError()}
            hint="The part of an image name before the first slash."
          />

          <Fieldset legend="Login">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="User name"
                data-autofocus={registry ? true : undefined}
                placeholder="none"
                {...field('username')}
                error={submitted && !username.trim() && willHavePassword && 'Enter a user name.'}
              />
              <SecretField
                label="Password"
                placeholder="none"
                {...field('password')}
                isSet={!!registry?.hasPassword}
                path={containerRegistryPath(name, 'authentication', 'password')}
                error={submitted && !willHavePassword && !!username.trim() && 'Enter a password, or clear the user name.'}
              />
            </SimpleGrid>
          </Fieldset>

          <OptionalFieldset legend="Mirror" empty={mirrorParts.every((part) => part === '')}>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Host name"
                placeholder="mirror.example.com"
                {...field('mirrorHostName')}
                hint="Images are downloaded from the mirror instead of from the registry itself."
              />
              <TextField
                label="Address"
                placeholder="192.0.2.1"
                {...field('mirrorAddress')}
                error={mirrorAddressError(submitted)}
              />
              <TextField
                label="Port"
                inputMode="numeric"
                placeholder="443"
                {...field('mirrorPort')}
                error={numberError(mirrorPort, 1, 65535)}
              />
              <TextField
                label="Path"
                placeholder="none"
                {...field('mirrorPath')}
                error={mirrorPath.trim() && !mirrorPath.trim().startsWith('/') && 'Enter a path that starts with a slash (/).'}
              />
            </SimpleGrid>
          </OptionalFieldset>

          <Fieldset legend="Options">
            <Stack gap="xs">
              <Group gap={4}>
                <Checkbox
                  label="Allow insecure connections"
                  checked={values.insecure}
                  onChange={(e) => field('insecure').onChange(e.target.checked)}
                />
                <InfoTooltip text="Accepts unencrypted connections and unknown certificates. Only for registries in your own network." />
              </Group>
              <Checkbox
                label="Disable this registry"
                checked={values.disabled}
                onChange={(e) => field('disabled').onChange(e.target.checked)}
              />
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}
