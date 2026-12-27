import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { isSecretName, type NameValueFormValues } from './containerForm'
import { child, childEntries } from './configTree'
import type { ConfigOp } from './vyosApi'

export interface EventValues {
  pattern: string
  syslogIdentifier: string
  scriptPath: string
  scriptArguments: string
  environment: NameValueFormValues[]
}

export interface LogEvent extends EventValues {
  name: string
}

export const BLANK_EVENT: EventValues = {
  pattern: '',
  syslogIdentifier: '',
  scriptPath: '',
  scriptArguments: '',
  environment: [],
}

const PATHS: FieldPaths<EventValues> = {
  pattern: ['filter', 'pattern'],
  syslogIdentifier: ['filter', 'syslog-identifier'],
  scriptPath: ['script', 'path'],
  scriptArguments: ['script', 'arguments'],
}

export const eventHandlerPath = () => ['service', 'event-handler']
export const eventPath = (name: string) => [...eventHandlerPath(), 'event', name]
export const eventEnvironmentPath = (name: string) => [...eventPath(name), 'script', 'environment']

export function parseEvents(handler: unknown): LogEvent[] {
  return childEntries(handler, 'event').map(([name, event]) => ({
    ...readFields(event, BLANK_EVENT, PATHS),
    name,
    environment: readEntries<{ name: string; value: string }, 'name'>(child(child(event, 'script'), 'environment'), {
      id: 'name',
      blank: { value: '' },
      fields: { value: ['value'] },
    }).map(({ name, value }) => ({ name, value: isSecretName(name) ? undefined : value })),
  }))
}

export function eventToOps(name: string, before: EventValues | undefined, after: EventValues): ConfigOp[] {
  const { environment } = before ?? BLANK_EVENT
  return [
    ...fieldOps(eventPath(name), before ?? BLANK_EVENT, after, PATHS),
    ...entryOps<NameValueFormValues, 'name'>({
      path: eventEnvironmentPath(name),
      id: 'name',
      before: environment,
      after: after.environment,
      blank: { value: undefined },
      fields: { value: ['value'] },
    }),
  ]
}
