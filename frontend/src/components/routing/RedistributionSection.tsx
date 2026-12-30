import { Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import type { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { child } from '../../lib/configTree'
import { numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import {
  blankRedistribution,
  parseRedistributions,
  redistributionPath,
  redistributionToOps,
  type Redistribution,
} from '../../lib/redistributionForm'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import FormDrawer from '../FormDrawer'
import PolicyNameField from '../PolicyNameField'
import RowAction from '../RowAction'
import Section from '../Section'
import SelectField from '../SelectField'
import TextField from '../TextField'

interface RedistributionSectionProps {
  /** Such as "BGP, IPv4". */
  protocol: string
  /** The path of the protocol's `redistribute` node, below `root`. */
  path: string[]
  /** Where the routing protocols are that `rows` reads. */
  root?: string[]
  /** From useQueuedConfig with the path `root`. */
  rows: ReturnType<typeof useQueuedConfig>['rows']
  title?: string
  /** What VyOS can take routes over from. */
  sources: string[]
  /** What to know about some of them. */
  sourceHints?: Record<string, string>
  /** Without it, a source has no options at all, like in Babel. */
  maxMetric?: number
  minMetric?: number
  /** Whether each source has a metric type, like in OSPF. */
  metricTypes?: boolean
  /** Whether the form has route maps. */
  routeMaps?: boolean
  /** Whether VyOS rejects a route map that doesn't exist. It never does for
   * another routing table. */
  needsRouteMaps?: boolean
  /** Offers other routing tables as a source: which versions of VyOS can't do
   * that. */
  tables?: string
}

const columns: Column<Redistribution>[] = [
  { label: 'Source', render: (entry) => entry.source, compare: (a, b) => compareNames(a.source, b.source), mono: true },
]
const metricColumn: Column<Redistribution> = { label: 'Metric', render: (entry) => entry.metric || 'default' }
const metricTypeColumn: Column<Redistribution> = { label: 'Metric type', render: (entry) => entry.metricType || '2' }
const routeMapColumn: Column<Redistribution> = { label: 'Route map', render: (entry) => entry.routeMap, mono: true }

const TABLE = 'table '

/** The routes that a routing protocol takes over from other sources. */
export default function RedistributionSection({
  title = 'Redistribution',
  root = ['protocols'],
  rows,
  ...props
}: RedistributionSectionProps) {
  const { protocol, path, maxMetric, metricTypes, routeMaps } = props
  const [form, setForm] = useState<{ entry?: Redistribution }>()

  const entries = rows(
    (protocols) => parseRedistributions(path.slice(root.length).reduce(child, protocols)),
    ({ source }) => redistributionPath(path, source),
  )

  return (
    <Section
      title={title}
      help="Passes on routes that this router knows from another source, such as its static routes."
      action={
        <Button aria-label={`Add source to ${title}`} onClick={() => setForm({})}>
          Add source
        </Button>
      }
    >
      <DataTable
        rows={entries}
        rowKey={(entry) => entry.source}
        columns={[...columns, ...(maxMetric ? [metricColumn] : []), ...(metricTypes ? [metricTypeColumn] : []), ...(routeMaps ? [routeMapColumn] : [])]}
        actions={(entry) => {
          const target = `${protocol} redistribution of ${entry.source}`
          return (
            <>
              {entry.queued !== 'deleted' && maxMetric && (
                <RowAction kind="edit" target={target} onClick={() => setForm({ entry })} />
              )}
              <DeleteAction row={entry} path={redistributionPath(path, entry.source)} target={target} />
            </>
          )
        }}
        empty="No sources yet."
      />
      {form && <SourceForm {...props} entry={form.entry} entries={entries} onClose={() => setForm(undefined)} />}
    </Section>
  )
}

interface SourceFormProps extends Omit<RedistributionSectionProps, 'root' | 'rows' | 'title'> {
  /** undefined = adding a new one. */
  entry?: Redistribution
  entries: Queued<Redistribution>[]
  onClose: () => void
}

function SourceForm({
  protocol,
  path,
  sources,
  sourceHints = {},
  maxMetric,
  minMetric = 0,
  metricTypes,
  routeMaps,
  needsRouteMaps,
  tables,
  entry,
  entries,
  onClose,
}: SourceFormProps) {
  const [values, setValues] = useState(entry ?? blankRedistribution())
  const source = values.source.trim()
  const isTable = values.source.startsWith(TABLE)
  const table = source.slice(TABLE.length)
  const existing = entry ? undefined : entries.find((other) => other.source === source)
  const ops = source && !(isTable && !table) ? redistributionToOps(path, entry, { ...values, source }) : []

  function field<K extends keyof Redistribution>(key: K) {
    return { value: values[key], onChange: (value: string) => setValues((v) => ({ ...v, [key]: value })) }
  }

  function sourceError(submitted: boolean) {
    if (submitted && !source) return 'Choose a source.'
    if (existing?.queued === 'deleted') return `Commit the deletion of ${source} before you add it again.`
    return existing && `${source} is already redistributed.`
  }

  return (
    <FormDrawer
      title={entry ? `Edit redistribution of ${source}` : `Add source to ${protocol}`}
      dirty={ops.length > 0 || values.metric !== (entry?.metric ?? '') || (!entry && values.routeMap !== '')}
      onSubmit={() =>
        queueChanges(ops, { kind: entry ? 'changed' : 'new', text: `${protocol} redistribution of ${source}` })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SelectField
            label="Source"
            data-autofocus={entry ? undefined : true}
            disabled={!!entry}
            options={tables ? [...sources, TABLE] : sources}
            labels={{ [TABLE]: 'another routing table' }}
            empty="Choose a source"
            value={isTable && !entry ? TABLE : values.source}
            onChange={(source) => setValues((v) => ({ ...v, source }))}
            error={!isTable && sourceError(submitted)}
            hint={sourceHints[source]}
          />
          {isTable && !entry && (
            <TextField
              label="Table"
              required
              inputMode="numeric"
              placeholder="100"
              value={values.source.slice(TABLE.length)}
              onChange={(number) => setValues((v) => ({ ...v, source: TABLE + number }))}
              error={(submitted && !table && 'Enter the number of the table.') || numberError(table, 1, 200) || sourceError(false)}
              hint={tables}
            />
          )}
          {maxMetric && (
            <SimpleGrid cols={2} spacing="xs">
              <TextField
                label="Metric"
                data-autofocus={entry ? true : undefined}
                inputMode="numeric"
                placeholder="default"
                {...field('metric')}
                error={numberError(values.metric, minMetric, maxMetric)}
              />
              {metricTypes && (
                <SelectField
                  label="Metric type"
                  options={['1', '2']}
                  empty="Default (2)"
                  {...field('metricType')}
                  hint={METRIC_TYPE_HINT}
                />
              )}
            </SimpleGrid>
          )}
          {routeMaps && (
            <PolicyNameField
              label="Route map"
              node="route-map"
              ifMissing={needsRouteMaps && !isTable ? undefined : 'Until there is one, no routes are taken over.'}
              {...field('routeMap')}
              hint="Decides which routes are taken over, and can change them. Without one, all of them are."
            />
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}

export const METRIC_TYPE_HINT =
  'With type 1, each router adds its own cost to the metric. With type 2, the metric is the same everywhere.'
