import { Alert, Code, Group, Radio, SimpleGrid, Stack } from '@mantine/core'
import type { Column } from '../../components/DataTable'
import { AreaHelp } from '../../components/AreaLayout'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import LoadState from '../../components/LoadState'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { quotesError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import { compareNames } from '../../lib/sortable'
import {
  blankTask,
  describeSchedule,
  INTERVAL_UNITS,
  intervalError,
  isCronSpec,
  joinInterval,
  parseTasks,
  programError,
  splitInterval,
  taskPath,
  taskToOps,
  type IntervalUnit,
  type SystemTask,
  type TaskSchedule,
} from '../../lib/systemTaskForm'

const columns: Column<SystemTask>[] = [
  { label: 'Name', render: (task) => task.name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  { label: 'Runs', render: describeSchedule, mono: true },
  { label: 'Program', render: (task) => `${task.program} ${task.arguments}`.trim(), mono: true },
]

export default function TasksPage() {
  const { rows, loaded, isError } = useQueuedConfig('system')
  const tasks = rows(parseTasks, (task) => taskPath(task.name))

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
      <AreaHelp text="VyOS doesn't report whether a task was successful. That it was started is in the log of the authorization." />
      <Alert color="yellow" py="xs" mb="md">
        A task runs a program that is already on the router, as root and with full rights. Only enter programs that you
        trust, and that nobody else can change.
      </Alert>
      <EntryList
        noun="task"
        rows={tasks}
        path={(name) => taskPath(name)}
        columns={columns}
        form={(task, onClose) => (
          <EntryDrawer
            noun="task"
            namePlaceholder="nightly-backup"
            entry={task}
            blank={blankTask()}
            rows={tasks}
            toOps={taskToOps}
            onClose={onClose}
          >
            {(form) => <TaskFields {...form} />}
          </EntryDrawer>
        )}
      />
    </LoadState>
  )
}

function TaskFields({ values, update, submitted, hasField }: FormState<SystemTask>) {
  const field = fieldOf({ values, update, hasField })
  const { count, unit } = splitInterval(values.interval)
  const cron = values.cron.trim()

  return (
    <>
      <TextField
        label="Program"
        required
        placeholder="/config/scripts/backup.sh"
        {...field('program')}
        error={programError(values.program) ?? (submitted && !values.program.trim() && 'Enter a program.')}
        hint="Has to exist and be executable, or VyOS rejects the commit. Files in /config are kept when VyOS is updated."
      />
      <TextField
        label="Arguments"
        placeholder="none"
        {...field('arguments')}
        error={quotesError(values.arguments)}
        hint="Everybody who can see the configuration can read them, so don't enter passwords. Write % as \%."
      />
      <Radio.Group
        label="Runs"
        size="xs"
        value={values.schedule}
        onChange={(schedule) => update('schedule', schedule as TaskSchedule)}
      >
        <Group gap="md" mt={4}>
          <Radio size="xs" value="interval" label="At an interval" />
          <Radio size="xs" value="cron" label="At certain times" />
        </Group>
      </Radio.Group>
      {values.schedule === 'interval' ? (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Every"
            required
            inputMode="numeric"
            placeholder="30"
            value={count}
            onChange={(count) => update('interval', joinInterval(count, unit))}
            error={intervalError(values.interval) ?? (submitted && !count && 'Enter a number.')}
            hint="Counted from the start of the hour, day or month: every 25 minutes means at :00, :25 and :50."
          />
          <SelectField
            label="Unit"
            options={Object.keys(INTERVAL_UNITS).slice(1)}
            empty="minutes"
            value={unit === 'minutes' ? '' : unit}
            onChange={(unit) => update('interval', joinInterval(count, (unit || 'minutes') as IntervalUnit))}
          />
        </SimpleGrid>
      ) : (
        <Stack gap="xs">
          <TextField
            label="Times"
            required
            placeholder="30 3 * * 1-5"
            {...field('cron')}
            error={quotesError(values.cron) ?? (submitted && !cron && 'Enter the times.')}
            hint="As in a crontab: minute, hour, day of the month, month and weekday. The example is 3:30 from Monday to Friday, by the clock of the router."
          />
          {cron && !isCronSpec(cron) && (
            <Alert color="yellow" py="xs">
              This doesn't look like five fields, such as <Code>30 3 * * *</Code>. VyOS doesn't check it, but with a
              wrong entry none of the tasks may run.
            </Alert>
          )}
        </Stack>
      )}
    </>
  )
}
