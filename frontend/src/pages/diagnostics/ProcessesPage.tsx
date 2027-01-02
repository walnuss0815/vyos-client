import { Alert, Button, Loader, Text } from '@mantine/core'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import Section from '../../components/Section'
import { useDiagnosis } from '../../hooks/useDiagnosis'
import { getProcesses, type Process } from '../../lib/diagnosticsApi'
import { formatBytes } from '../../lib/formatBytes'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'

const columns: Column<Process>[] = [
  { label: 'Process', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  {
    label: 'Memory',
    render: ({ memoryBytes }) => formatBytes(memoryBytes),
    compare: (a, b) => compareNumbers(a.memoryBytes, b.memoryBytes),
  },
  {
    label: 'Share',
    render: ({ memoryPercent }) => `${memoryPercent}%`,
    compare: (a, b) => compareNumbers(a.memoryPercent, b.memoryPercent),
  },
  { label: 'User', render: ({ user }) => user, compare: (a, b) => compareStrings(a.user, b.user), mono: true },
  { label: 'Process ID', render: ({ id }) => id, compare: (a, b) => compareNumbers(a.id, b.id), mono: true },
]

export default function ProcessesPage() {
  const { run, running, result, error, startedAt } = useDiagnosis('processes', () => getProcesses())

  return (
    <>
      <AreaAction>
        <Button loading={running} onClick={() => run()}>
          {error && !running ? 'Try again' : result ? 'Refresh' : 'Show processes'}
        </Button>
      </AreaAction>
      {running && !result && <Loader size="sm" role="status" aria-label="Loading" />}
      {error && !running && <Alert color="red">{error}</Alert>}
      {result && (
        <Section title="Processes" help={'VyOS cuts off long names with a "+".'}>
          <Text size="sm" mb="xs">
            The {result.processes.length} processes with the most memory at {startedAt}
          </Text>
          <DataTable
            rows={result.processes}
            rowKey={({ id }) => String(id)}
            columns={columns}
            empty="No processes found."
            sortedBy="Memory"
            sortedDescending
          />
        </Section>
      )}
    </>
  )
}
