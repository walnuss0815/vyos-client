import { Anchor, Badge, Button, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import {
  EnvironmentField,
  NetworkFields,
  PortsField,
  VolumesField,
  type ContainerFieldsProps,
} from '../../components/container/ContainerFields'
import ContainerImageField from '../../components/container/ContainerImageField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import TextField from '../../components/TextField'
import { useOwnContainer } from '../../hooks/useOwnContainer'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { containerFormToOps, containerToFormValues } from '../../lib/containerForm'
import {
  containerNamePath,
  containerNetworkPath,
  parseContainerNetworks,
  parseContainers,
} from '../../lib/containerParse'
import { blankContainerDefinition, type ContainerDefinition, type ContainerNetwork } from '../../lib/containerTypes'
import { newNameError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { useContainerImageUpdateChecksStore } from '../../store/containerImageUpdateChecks'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<ContainerDefinition>[] = [
  {
    label: 'Name',
    render: ({ name }) => (
      <Anchor component={Link} to={`/container/containers/${encodeURIComponent(name)}`} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareStrings(a.name, b.name),
    mono: true,
  },
  { label: 'Image', render: (container) => container.image, mono: true },
  {
    label: 'Network',
    render: (container) =>
      container.allowHostNetworks ? 'shared with router' : container.networks.map((n) => n.networkName).join(', '),
  },
  {
    label: 'Ports',
    render: (container) =>
      container.ports.map((p) => `${p.source ?? '?'}→${p.destination ?? '?'}/${p.protocol ?? 'tcp'}`).join(', ') || 'none',
    mono: true,
  },
  { label: 'Description', render: (container) => container.description },
]

export default function ContainersPage() {
  const { rows, loaded, isError } = useQueuedConfig('container')
  const containers = rows(parseContainers, (container) => containerNamePath(container.name))
  const networks = rows(parseContainerNetworks, (network) => containerNetworkPath(network.name))
  const { ownName, deleteWarning } = useOwnContainer()
  const checks = useContainerImageUpdateChecksStore((s) => s.checks)
  const [adding, setAdding] = useState(false)

  const addButton = <Button onClick={() => setAdding(true)}>Add container</Button>

  function hasUpdate({ name, image }: ContainerDefinition) {
    const check = checks[name]
    return check?.image === image && check?.result.updateAvailable
  }

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load container configuration.">
        <DataTable
          rows={containers}
          rowKey={(container) => container.name}
          columns={columns}
          badges={(container) => (
            <>
              {container.name === ownName && <Badge>This app</Badge>}
              {container.disabled && <Badge color="gray">Disabled</Badge>}
              {container.privileged && <Badge color="yellow">Privileged</Badge>}
              {hasUpdate(container) && <Badge color="blue">Update available</Badge>}
            </>
          )}
          actions={(container) => (
            <DeleteAction
              row={container}
              path={containerNamePath(container.name)}
              target={`container ${container.name}`}
              warning={deleteWarning(container.name)}
            />
          )}
          empty="No containers yet."
          emptyAction={addButton}
        />
      </LoadState>

      {adding && <AddContainer containers={containers} networks={networks} onClose={() => setAdding(false)} />}
    </>
  )
}

interface AddContainerProps {
  containers: Queued<ContainerDefinition>[]
  networks: Queued<ContainerNetwork>[]
  onClose: () => void
}

const blank = containerToFormValues(blankContainerDefinition())

function AddContainer({ containers, networks, onClose }: AddContainerProps) {
  const [nameInput, setNameInput] = useState('')
  const [values, setValues] = useState(blank)

  const name = nameInput.trim()
  const update: ContainerFieldsProps['update'] = (key, value) => setValues((v) => ({ ...v, [key]: value }))

  return (
    <FormDrawer
      title="Add container"
      dirty={name !== '' || JSON.stringify(values) !== JSON.stringify(blank)}
      onSubmit={() =>
        queueChanges(containerFormToOps(name, blank, values), { kind: 'new', text: `container ${name}` })
      }
      onClose={onClose}
    >
      {(submitted) => {
        const fields = { values, update, submitted }
        return (
          <Stack gap="sm">
            <TextField
              label="Name"
              required
              data-autofocus
              placeholder="web"
              value={nameInput}
              onChange={setNameInput}
              error={
                (submitted || name) &&
                (newNameError(name, containers) ??
                  (/^[-a-zA-Z0-9]+$/.test(name) ? undefined : 'Use only letters, digits and -.'))
              }
            />
            <ContainerImageField
              value={values.image}
              onChange={(image) => update('image', image)}
              submitted={submitted}
            />
            <NetworkFields {...fields} networks={networks} />
            <PortsField {...fields} />
            <VolumesField {...fields} />
            <EnvironmentField {...fields} path={containerNamePath(name)} />
            <Text size="xs" c="dimmed">
              You find all other settings on the page of the container, also before you commit it.
            </Text>
          </Stack>
        )
      }}
    </FormDrawer>
  )
}
