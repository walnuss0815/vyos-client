import { Alert, Badge, Button, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import InterfaceDetails from '../../components/interfaces/InterfaceDetails'
import InterfaceForm from '../../components/interfaces/InterfaceForm'
import { PppoeFields, PppoeOptions } from '../../components/interfaces/PppoeFields'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { keptEntries } from '../../lib/formFields'
import { interfaceNameError, nextInterfaceName, parseInterfaces } from '../../lib/interfaceParse'
import { pppoeDefaultRoute, pppoeFormat, pppoePath, pppoeState, type PppoeState, type PppoeValues } from '../../lib/pppoeForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { getLinkChanges } from '../../lib/vyosApi'

type Row = Queued<PppoeValues & { name: string }>

const KIND = 'PPPoE connection'

const STATES: Record<PppoeState, { label: string; color: string }> = {
  connected: { label: 'Connected', color: 'green' },
  connecting: { label: 'Connecting', color: 'yellow' },
  waiting: { label: 'Waits for traffic', color: 'gray' },
  down: { label: 'Not connected', color: 'red' },
}

const parse = (tree: unknown) => parseInterfaces(tree, 'pppoe', pppoeFormat.parse)

export default function PppoePage() {
  const queryClient = useQueryClient()
  const { rows, data, loaded, isError } = useQueuedConfig('interfaces')
  const live = useInterfaces()
  const warnings = useConnectionWarnings(data?.data)
  const [form, setForm] = useState<{ connection?: Row }>()

  const connections = rows(parse, ({ name }) => pppoePath(name))
  const onRouter = parse(data?.data)
  const active = onRouter.filter(({ disabled }) => !disabled)
  const liveOf = (name: string) => live.data?.find((iface) => iface.name === name)
  // After a commit, the last answer doesn't know a new connection yet.
  const isOutdated = live.isError || (live.isFetching && queryClient.getQueryState(['interfaces'])?.isInvalidated)

  /** Undefined if there is nothing certain to say. */
  function stateOf(name: string): PppoeState | undefined {
    const connection = active.find((other) => other.name === name)
    if (!connection || !live.data) return
    const state = pppoeState(connection, liveOf(name))
    return isOutdated && state !== 'connected' ? undefined : state
  }

  const columns: Column<Row>[] = [
    { label: 'Name', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    {
      label: 'State',
      render: ({ name }) => {
        const state = stateOf(name)
        return (
          state && (
            <>
              <Badge component="span" color={STATES[state].color} miw="max-content">
                {STATES[state].label}
              </Badge>
              {state === 'connected' && <ConnectedSince name={name} />}
            </>
          )
        )
      },
    },
    {
      label: 'Address',
      render: ({ name }) =>
        stateOf(name) === 'connected' &&
        liveOf(name)
          ?.addresses.filter(({ scope }) => scope === 'global')
          .map(({ address }) => address)
          .join(', '),
      mono: true,
    },
    { label: 'Through', render: ({ source }) => source, mono: true },
    { label: 'User name', render: ({ username }) => username, mono: true },
    { label: 'Description', render: ({ description }) => description },
  ]

  const editWarning = form?.connection && warnings.edit(form.connection.name)
  const edited = form?.connection && liveOf(form.connection.name)

  const addButton = <Button onClick={() => setForm({})}>Add connection</Button>

  return (
    <>
      <AreaAction>
        {addButton}
      </AreaAction>

      {live.isError && connections.length > 0 && <LoadError>Failed to load the state of the connections.</LoadError>}
      <LoadState loaded={loaded} isError={isError} error="Failed to load interface configuration.">
        <CommitProblems
          problems={keptEntries(connections)
            .filter(({ source }) => !source)
            .map(({ name }) => `${name} needs an interface to connect through.`)}
        />
        <DataTable
          rows={connections}
          rowKey={({ name }) => name}
          columns={columns}
          badges={({ disabled }) => disabled && <Badge color="gray">Disabled</Badge>}
          actions={(connection) => (
            <>
              {connection.queued !== 'deleted' && (
                <RowAction kind="edit" target={`${KIND} ${connection.name}`} onClick={() => setForm({ connection })} />
              )}
              <DisableAction
                row={connection}
                path={pppoePath(connection.name)}
                target={`${KIND} ${connection.name}`}
                warning={warnings.disable(connection.name)}
                // Undoing a queued disable changes nothing on the router.
                enableWarning={
                  onRouter.find(({ name }) => name === connection.name)?.disabled
                    ? warnings.enable(connection, pppoeDefaultRoute)
                    : undefined
                }
                locked={warnings.loading}
              />
              <DeleteAction
                row={connection}
                path={pppoePath(connection.name)}
                target={`${KIND} ${connection.name}`}
                warning={warnings.delete(connection.name)}
                disabled={warnings.loading}
              />
            </>
          )}
          empty="No PPPoE connections yet."
          emptyAction={addButton}
        />
      </LoadState>

      {form && (
        <InterfaceForm
          kind={KIND}
          format={pppoeFormat}
          iface={form.connection}
          initialName={form.connection?.name ?? nextInterfaceName('pppoe', connections)}
          checkName={(name) => interfaceNameError(name, 'pppoe', connections)}
          path={(name) => pppoePath(name)}
          target={(name) => `${KIND} ${name}`}
          notice={
            <>
              {editWarning && (
                <Alert color="red" py="xs">
                  {editWarning}
                </Alert>
              )}
              {edited && (
                <InterfaceDetails
                  iface={edited}
                  dhcp={false}
                  prefixRequests={active.find(({ name }) => name === edited.name)?.prefixRequests}
                />
              )}
            </>
          }
          disableWarning={form.connection && warnings.disable(form.connection.name, false)}
          unknownNote={form.connection && warnings.unknownNote(form.connection.name)}
          Fields={PppoeFields}
          Options={PppoeOptions}
          isDialUp
          defaultRoute={pppoeDefaultRoute}
          onClose={() => setForm(undefined)}
        />
      )}
    </>
  )
}

/** VyOS makes the interface anew for each connection, so it is up since that
 * began. 2025.11 often doesn't know the time. */
function ConnectedSince({ name }: { name: string }) {
  const { data } = useLiveState({ queryKey: ['link-changes', name], queryFn: () => getLinkChanges(name) })
  return (
    data?.upSince && (
      <Text span size="xs" c="dimmed" className="block">
        since {data.upSince}, router time
      </Text>
    )
  )
}
