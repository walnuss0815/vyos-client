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
import RowAction from '../RowAction'
import Section from '../Section'
import SelectField from '../SelectField'
import TextField from '../TextField'

interface RedistributionSectionProps {
  /** Such as "BGP, IPv4". */
  protocol: string
  /** The path of the protocol's `redistribute` node, below `protocols`. */
  path: string[]
  /** From useQueuedConfig('protocols'). */
  rows: ReturnType<typeof useQueuedConfig>['rows']
  title?: string
  /** What VyOS can take routes over from. */
  sources: string[]
  maxMetric: number
  /** Whether each source has a metric type, like in OSPF. */
  metricTypes?: boolean
}

const columns: Column<Redistribution>[] = [
  { label: 'Source', render: (entry) => entry.source, compare: (a, b) => compareNames(a.source, b.source), mono: true },
  { label: 'Metric', render: (entry) => entry.metric || 'default' },
]
const metricTypeColumn: Column<Redistribution> = { label: 'Metric type', render: (entry) => entry.metricType || '2' }

/** The routes that a routing protocol takes over from other sources. */
export default function RedistributionSection({ title = 'Redistribution', rows, ...props }: RedistributionSectionProps) {
  const { protocol, path, metricTypes } = props
  const [form, setForm] = useState<{ entry?: Redistribution }>()

  const entries = rows(
    (protocols) => parseRedistributions(path.slice(1).reduce(child, protocols)),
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
        columns={metricTypes ? [...columns, metricTypeColumn] : columns}
        actions={(entry) => {
          const target = `${protocol} redistribution of ${entry.source}`
          return (
            <>
              {entry.queued !== 'deleted' && (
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

interface SourceFormProps extends Omit<RedistributionSectionProps, 'rows' | 'title'> {
  /** undefined = adding a new one. */
  entry?: Redistribution
  entries: Queued<Redistribution>[]
  onClose: () => void
}

function SourceForm({ protocol, path, sources, maxMetric, metricTypes, entry, entries, onClose }: SourceFormProps) {
  const [values, setValues] = useState(entry ?? blankRedistribution())
  const { source } = values
  const existing = entry ? undefined : entries.find((other) => other.source === source)
  const ops = source ? redistributionToOps(path, entry, values) : []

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
      dirty={ops.length > 0 || values.metric !== (entry?.metric ?? '')}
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
            options={sources}
            empty="Choose a source"
            {...field('source')}
            error={sourceError(submitted)}
          />
          <SimpleGrid cols={2} spacing="xs">
            <TextField
              label="Metric"
              data-autofocus={entry ? true : undefined}
              inputMode="numeric"
              placeholder="default"
              {...field('metric')}
              error={numberError(values.metric, 0, maxMetric)}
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
        </Stack>
      )}
    </FormDrawer>
  )
}

export const METRIC_TYPE_HINT =
  'With type 1, each router adds its own cost to the metric. With type 2, the metric is the same everywhere.'
