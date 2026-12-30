import { Anchor, Badge, Button, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import InterfaceField from '../../components/InterfaceField'
import LoadState from '../../components/LoadState'
import {
  Dhcpv6Fields,
  NameServersField,
  PrefixesField,
  type RouterAdvertFieldsProps,
} from '../../components/service/RouterAdvertFields'
import { useOps } from '../../hooks/useOps'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { newNameError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_ROUTER_ADVERT,
  parseRouterAdverts,
  routerAdvertInterfacePath,
  routerAdvertPath,
  routerAdvertToOps,
  type RouterAdvertInterface,
} from '../../lib/serviceRouterAdvertForm'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<RouterAdvertInterface>[] = [
  {
    label: 'Interface',
    render: ({ name }) => (
      <Anchor component={Link} to={`/service/router-advert/${encodeURIComponent(name)}`} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareNames(a.name, b.name),
    mono: true,
  },
  { label: 'Prefixes', render: (row) => row.prefixes.map(({ prefix }) => prefix).join(', '), mono: true },
  { label: 'Routes', render: (row) => row.routes.map(({ prefix }) => prefix).join(', '), mono: true },
  { label: 'Name servers', render: (row) => row.nameServers.join(', '), mono: true },
  { label: 'DHCPv6', render: (row) => (row.managed ? 'addresses' : row.otherConfig ? 'other settings' : '') },
]

export default function RouterAdvertPage() {
  const { rows, loaded, isError } = useServiceConfig()
  const interfaces = rows(
    (service) => parseRouterAdverts(child(service, 'router-advert')),
    (row) => routerAdvertInterfacePath(row.name),
  )
  const [adding, setAdding] = useState(false)

  const addButton = <Button onClick={() => setAdding(true)}>Add interface</Button>

  /** Without interfaces the service does nothing, so it goes with the last. */
  function deletePath({ name, queued }: Queued<RouterAdvertInterface>) {
    const isLast = interfaces.every((other) => other.name === name || other.queued === 'deleted')
    return isLast && queued !== 'new' ? routerAdvertPath() : routerAdvertInterfacePath(name)
  }

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
        <DataTable
          rows={interfaces}
          rowKey={(row) => row.name}
          columns={columns}
          badges={(row) => row.noSendAdvert && <Badge color="yellow">Not sending</Badge>}
          actions={(row) => (
            <DeleteAction row={row} path={deletePath(row)} target={`router advertisements on ${row.name}`} />
          )}
          empty="No router advertisements yet. They tell devices which IPv6 addresses and which router to use."
          emptyAction={addButton}
        />
      </LoadState>

      {adding && <AddInterface rows={interfaces} onClose={() => setAdding(false)} />}
    </>
  )
}

function AddInterface({ rows, onClose }: { rows: Queued<RouterAdvertInterface>[]; onClose: () => void }) {
  const [nameInput, setNameInput] = useState('')
  const [values, setValues] = useState(BLANK_ROUTER_ADVERT)

  const name = nameInput.trim()
  const { ops, hasField } = useOps(
    () => routerAdvertToOps(name, undefined, values),
    (clean) => setValues((v) => clean(v)),
  )
  const update: RouterAdvertFieldsProps['update'] = (key, value) => setValues((v) => ({ ...v, [key]: value }))

  return (
    <FormDrawer
      title="Add router advertisements"
      dirty={name !== '' || ops.length > 1}
      onSubmit={() => queueChanges(ops, { kind: 'new', text: `router advertisements on ${name}` })}
      onClose={onClose}
    >
      {(submitted) => {
        const fields = { values, update, submitted, hasField }
        return (
          <Stack gap="sm">
            <InterfaceField
              label="Interface"
              required
              data-autofocus
              placeholder="eth1"
              value={nameInput}
              onChange={setNameInput}
              error={name ? newNameError(name, rows) : submitted && 'Enter an interface.'}
              hint="Where the devices are."
            />
            <PrefixesField {...fields} />
            <NameServersField {...fields} />
            <Dhcpv6Fields {...fields} />
            <Text size="xs" c="dimmed">
              You find all other settings on the page of the interface, also before you commit it.
            </Text>
          </Stack>
        )
      }}
    </FormDrawer>
  )
}
