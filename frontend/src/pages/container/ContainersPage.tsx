import { Anchor, Badge, Button, Stack } from '@mantine/core'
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
import ContainerStateBadge from '../../components/container/ContainerStateBadge'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import FormDrawer from '../../components/FormDrawer'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import TextField from '../../components/TextField'
import { useContainerStates } from '../../hooks/useContainerStates'
import { useOps } from '../../hooks/useOps'
import { useOwnContainer } from '../../hooks/useOwnContainer'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useSystemInfo } from '../../hooks/useSystemInfo'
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

const nameColumn: Column<ContainerDefinition> = {
  label: 'Name',
  render: ({ name }) => (
    <Anchor component={Link} to={`/container/containers/${encodeURIComponent(name)}`} inherit>
      {name}
    </Anchor>
  ),
  compare: (a, b) => compareStrings(a.name, b.name),
  mono: true,
}

const configColumns: Column<ContainerDefinition>[] = [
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
  const { ownName, loading, lossWarning, enableWarning } = useOwnContainer()
  const states = useContainerStates()
  const checks = useContainerImageUpdateChecksStore((s) => s.checks)
  const updateChecks = useSystemInfo().data?.containerUpdateChecksEnabled
  const [adding, setAdding] = useState(false)

  const addButton = <Button onClick={() => setAdding(true)}>Add container</Button>

  const stateColumn: Column<ContainerDefinition> = {
    label: 'State',
    render: ({ name }) => {
      const state = states.stateOf(name)
      return state && <ContainerStateBadge state={state} />
    },
  }

  function hasUpdate({ name, image }: ContainerDefinition) {
    const check = checks[name]
    return updateChecks && check?.image === image && check?.result.updateAvailable
  }

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load container configuration.">
        {states.isError && <LoadError>Failed to load the state of the containers.</LoadError>}
        <DataTable
          rows={containers}
          rowKey={(container) => container.name}
          columns={[nameColumn, stateColumn, ...configColumns]}
          badges={(container) => (
            <>
              {container.name === ownName && <Badge miw="max-content">This app</Badge>}
              {container.disabled && <Badge color="gray" miw="max-content">Disabled</Badge>}
              {container.privileged && <Badge color="yellow" miw="max-content">Privileged</Badge>}
              {hasUpdate(container) && <Badge color="blue" miw="max-content">Update available</Badge>}
            </>
          )}
          actions={(container) => {
            const action = {
              row: container,
              path: containerNamePath(container.name),
              target: `container ${container.name}`,
              warning: lossWarning(container.name),
            }
            // Until the container of this app is known, the questions can't be right.
            return (
              <>
                <DisableAction
                  {...action}
                  enableWarning={enableWarning(container.name, container.allowHostNetworks)}
                  locked={loading}
                />
                <DeleteAction {...action} disabled={loading} />
              </>
            )
          }}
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
  const { ops, hasField } = useOps(
    () => containerFormToOps(name, blank, values),
    (clean) => setValues((v) => clean(v)),
  )
  const update: ContainerFieldsProps['update'] = (key, value) => setValues((v) => ({ ...v, [key]: value }))

  return (
    <FormDrawer
      title="Add container"
      dirty={name !== '' || JSON.stringify(values) !== JSON.stringify(blank)}
      onSubmit={() =>
        queueChanges(ops, { kind: 'new', text: `container ${name}` })
      }
      onClose={onClose}
    >
      {(submitted) => {
        const fields = { values, update, submitted, hasField }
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
          </Stack>
        )
      }}
    </FormDrawer>
  )
}
