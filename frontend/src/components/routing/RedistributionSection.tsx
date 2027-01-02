import { Alert, Button, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useOps } from '../../hooks/useOps'
import type { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { child } from '../../lib/configTree'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import {
  blankRedistribution,
  parseRedistributions,
  redistributionPath,
  redistributionToOps,
  type Redistribution,
  type RedistributionLevel,
} from '../../lib/redistributionForm'
import { ISIS_LEVEL_NAMES, ISIS_LEVELS } from '../../lib/isisForm'
import { compareNames } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import Fieldset from '../Fieldset'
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
  /** Offers other routing tables as a source, with what to know about them. */
  tables?: boolean | string
  /** The levels of IS-IS that this router has: each source has its options for
   * each level. */
  levels?: string[]
}

const columns: Column<Redistribution>[] = [
  { label: 'Source', render: (entry) => entry.source, compare: (a, b) => compareNames(a.source, b.source), mono: true },
]
const metricColumn: Column<Redistribution> = { label: 'Metric', render: (entry) => entry.metric || 'default' }
const metricTypeColumn: Column<Redistribution> = { label: 'Metric type', render: (entry) => entry.metricType || '2' }
const routeMapColumn: Column<Redistribution> = { label: 'Route map', render: (entry) => entry.routeMap, mono: true }

const levelColumns = ISIS_LEVELS.map(
  (name): Column<Redistribution> => ({
    label: ISIS_LEVEL_NAMES[name],
    render: ({ levels }) => {
      const level = levels?.find((other) => other.level === name)
      if (!level) return ''
      // VyOS ignores the route map if there is a metric.
      if (level.metric) return `metric ${level.metric}`
      return level.routeMap ? `route map ${level.routeMap}` : 'all routes'
    },
  }),
)

const TABLE = 'table '

/** The routes that a routing protocol takes over from other sources. */
export default function RedistributionSection({
  title = 'Redistribution',
  root = ['protocols'],
  rows,
  ...props
}: RedistributionSectionProps) {
  const { protocol, path, maxMetric, metricTypes, routeMaps, levels } = props
  const [form, setForm] = useState<{ entry?: Redistribution }>()

  const entries = rows(
    (protocols) => parseRedistributions(path.slice(root.length).reduce(child, protocols)),
    ({ source }) => redistributionPath(path, source),
  )

  const addButton = (
    <Button aria-label={`Add source to ${title}`} onClick={() => setForm({})}>
      Add source
    </Button>
  )

  return (
    <Section
      title={title}
      help="Passes on routes that this router knows from another source, such as its static routes."
      action={addButton}
    >
      <DataTable
        rows={entries}
        rowKey={(entry) => entry.source}
        columns={levels ? [...columns, ...levelColumns] : [...columns, ...(maxMetric ? [metricColumn] : []), ...(metricTypes ? [metricTypeColumn] : []), ...(routeMaps ? [routeMapColumn] : [])]}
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
        emptyAction={addButton}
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
  levels,
  entry,
  entries,
  onClose,
}: SourceFormProps) {
  const [values, setValues] = useState(entry ?? blankRedistribution())
  const source = values.source.trim()
  const isTable = values.source.startsWith(TABLE)
  const table = source.slice(TABLE.length)
  const existing = entry ? undefined : entries.find((other) => other.source === source)
  const { ops, hasField } = useOps(
    () =>
      source && !(isTable && !table) ? redistributionToOps(path, entry, { ...values, source }) : [],
    (clean) => setValues((v) => clean(v, entry)),
  )
  const { has } = useRouterOptions()
  const offersTables = !!tables && has([...path, 'table'])
  const field = fieldOf<Omit<Redistribution, 'levels'>>({
    values,
    update: (key, value) => setValues((v) => ({ ...v, [key]: value })),
    hasField,
  })

  const chosenLevels = values.levels ?? []
  const setLevels = (levels: RedistributionLevel[]) => setValues((v) => ({ ...v, levels }))

  function sourceError(submitted: boolean) {
    if (submitted && !source) return 'Choose a source.'
    if (existing?.queued === 'deleted') return `Commit the deletion of ${source} before you add it again.`
    return existing && `${source} is already redistributed.`
  }

  return (
    <FormDrawer
      title={entry ? `Edit redistribution of ${source}` : `Add source to ${protocol}`}
      dirty={ops.length > 0 || values.metric !== (entry?.metric ?? '') || (!entry && (values.routeMap !== '' || chosenLevels.length > 0))}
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
            locked={!!entry}
            options={offersTables ? [...sources, TABLE] : sources}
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
              hint={typeof tables === 'string' ? tables : undefined}
            />
          )}
          {levels && maxMetric && (
            <LevelFields
              levels={levels}
              maxMetric={maxMetric}
              value={chosenLevels}
              onChange={setLevels}
              submitted={submitted}
            />
          )}
          {maxMetric && !levels && (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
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
          {routeMaps && !levels && (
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

interface LevelFieldsProps {
  levels: string[]
  maxMetric: number
  value: RedistributionLevel[]
  onChange: (value: RedistributionLevel[]) => void
  submitted: boolean
}

/** The options for each level of IS-IS. */
function LevelFields({ levels, maxMetric, value, onChange, submitted }: LevelFieldsProps) {
  const isMissing = submitted && value.length === 0
  return ISIS_LEVELS.filter((name) => levels.includes(name) || value.some(({ level }) => level === name)).map((name, i) => {
    const level = value.find((other) => other.level === name)
    const others = value.filter((other) => other.level !== name)
    const change = (changed: Partial<RedistributionLevel>) =>
      level && onChange(value.map((other) => (other === level ? { ...level, ...changed } : other)))
    const label = ISIS_LEVEL_NAMES[name]
    return (
      <Fieldset key={name} legend={label}>
        <Stack gap="xs">
          <CheckField
            label={`Announce in ${label.toLowerCase()}`}
            value={!!level}
            onChange={(isOn) => onChange(isOn ? [...others, { level: name, metric: '', routeMap: '' }] : others)}
            error={
              isMissing && i === 0
                ? 'Choose at least one level.'
                : level && !levels.includes(name)
                  ? 'This router only has the other level, see the settings.'
                  : undefined
            }
          />
          {level && (
            <>
              <PolicyNameField
                label={`Route map, ${label.toLowerCase()}`}
                node="route-map"
                ifMissing="Until there is one, no routes are taken over."
                value={level.routeMap}
                onChange={(routeMap) => change({ routeMap })}
                hint="Decides which routes are taken over, and can change them. Without one, all of them are."
              />
              <TextField
                label={`Metric, ${label.toLowerCase()}`}
                inputMode="numeric"
                placeholder="0"
                value={level.metric}
                onChange={(metric) => change({ metric })}
                error={numberError(level.metric, 0, maxMetric)}
              />
              {level.metric.trim() && level.routeMap.trim() && (
                <Alert color="yellow" py="xs">
                  VyOS ignores the route map if there is a metric, and takes over all routes. Leave the metric empty and
                  set it in the route map.
                </Alert>
              )}
            </>
          )}
        </Stack>
      </Fieldset>
    )
  })
}

export const METRIC_TYPE_HINT =
  'With type 1, each router adds its own cost to the metric. With type 2, the metric is the same everywhere.'
