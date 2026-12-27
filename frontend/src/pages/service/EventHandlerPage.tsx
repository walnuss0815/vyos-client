import { Button, Fieldset, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import LoadState from '../../components/LoadState'
import NameValuesField from '../../components/NameValuesField'
import RowAction from '../../components/RowAction'
import TextField from '../../components/TextField'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { newNameError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  BLANK_EVENT,
  eventEnvironmentPath,
  eventHandlerPath,
  eventPath,
  eventToOps,
  parseEvents,
  type LogEvent,
  type EventValues,
} from '../../lib/serviceEventHandlerForm'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<LogEvent>[] = [
  { label: 'Name', render: (event) => event.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Pattern', render: (event) => event.pattern, mono: true },
  { label: 'Program', render: (event) => event.syslogIdentifier || 'any', mono: true },
  { label: 'Script', render: (event) => `${event.scriptPath} ${event.scriptArguments}`.trim(), mono: true },
]

export default function EventHandlerPage() {
  const { rows, loaded, isError } = useServiceConfig()
  const events = rows(
    (service) => parseEvents(child(service, 'event-handler')),
    (event) => eventPath(event.name),
  )
  const [form, setForm] = useState<{ event?: LogEvent }>()

  const addButton = <Button onClick={() => setForm({})}>Add event</Button>

  /** Without events the service does nothing, so it goes with the last. */
  function deletePath({ name, queued }: Queued<LogEvent>) {
    const isLast = events.every((other) => other.name === name || other.queued === 'deleted')
    return isLast && queued !== 'new' ? eventHandlerPath() : eventPath(name)
  }

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
        <DataTable
          rows={events}
          rowKey={(event) => event.name}
          columns={columns}
          actions={(event) => {
            const target = `event ${event.name}`
            return (
              <>
                {event.queued !== 'deleted' && (
                  <RowAction kind="edit" target={target} onClick={() => setForm({ event })} />
                )}
                <DeleteAction row={event} path={deletePath(event)} target={target} />
              </>
            )
          }}
          empty="No events yet. An event runs a script when a message appears in the log."
          emptyAction={addButton}
        />
      </LoadState>

      {form && <EventForm event={form.event} events={events} onClose={() => setForm(undefined)} />}
    </>
  )
}

interface EventFormProps {
  /** undefined = adding a new event. */
  event?: LogEvent
  events: Queued<LogEvent>[]
  onClose: () => void
}

function EventForm({ event, events, onClose }: EventFormProps) {
  const [nameInput, setNameInput] = useState(event?.name ?? '')
  const [values, setValues] = useState<EventValues>(event ?? BLANK_EVENT)

  const name = nameInput.trim()
  const ops = eventToOps(name, event, values)

  function field<K extends keyof EventValues>(key: K) {
    return { value: values[key], onChange: (value: EventValues[K]) => setValues((v) => ({ ...v, [key]: value })) }
  }

  return (
    <FormDrawer
      title={event ? `Edit event ${name}` : 'Add event'}
      dirty={ops.length > 0 || (!event && name !== '')}
      onSubmit={() => queueChanges(ops, { kind: event ? 'changed' : 'new', text: `event ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!event}
            disabled={!!event}
            data-autofocus={event ? undefined : true}
            placeholder="link-down"
            value={nameInput}
            onChange={setNameInput}
            error={
              !event &&
              (submitted || name) &&
              (newNameError(name, events) ?? (/\s/.test(name) && "Can't contain spaces."))
            }
          />
          <Fieldset legend="Log messages">
            <Stack gap="xs">
              <TextField
                label="Pattern"
                required
                data-autofocus={event ? true : undefined}
                placeholder="eth0: .* link down"
                {...field('pattern')}
                error={submitted && !values.pattern.trim() && 'Enter a pattern.'}
                hint="A regular expression. The script runs for each message that it matches."
              />
              <TextField
                label="Program"
                placeholder="any"
                {...field('syslogIdentifier')}
                hint="Only messages of this program, as it is called in the log, such as kernel or sshd."
              />
            </Stack>
          </Fieldset>
          <Fieldset legend="Script">
            <Stack gap="xs">
              <TextField
                label="Path"
                required
                placeholder="/config/scripts/notify.sh"
                {...field('scriptPath')}
                error={submitted && !values.scriptPath.trim() && 'Enter a path.'}
                hint="An executable file that already exists on the router. Only what is below /config survives an upgrade of VyOS."
              />
              <TextField label="Arguments" placeholder="none" {...field('scriptArguments')} />
            </Stack>
          </Fieldset>
          <NameValuesField
            legend="Environment variables"
            entryName="variable"
            entries={values.environment}
            onChange={field('environment').onChange}
            submitted={submitted}
            path={eventEnvironmentPath(name)}
            example={{ name: 'LEVEL', value: 'critical' }}
            checkName={(name) =>
              name === 'message'
                ? 'VyOS uses this name for the log message.'
                : /\s/.test(name) && "Can't contain spaces."
            }
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
