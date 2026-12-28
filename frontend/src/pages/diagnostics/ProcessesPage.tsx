import { Text } from '@mantine/core'
import DataTable, { type Column } from '../../components/DataTable'
import DiagnosisForm from '../../components/diagnostics/DiagnosisForm'
import { useDiagnosis } from '../../hooks/useDiagnosis'
import { getProcesses, type Process } from '../../lib/diagnosticsApi'
import { formatBytes } from '../../lib/formatBytes'

const columns: Column<Process>[] = [
  { label: 'Process', render: ({ name }) => name, mono: true },
  { label: 'Memory', render: ({ memoryBytes }) => formatBytes(memoryBytes) },
  { label: 'Share', render: ({ memoryPercent }) => `${memoryPercent}%` },
  { label: 'User', render: ({ user }) => user, mono: true },
  { label: 'Process ID', render: ({ id }) => id, mono: true },
]

export default function ProcessesPage() {
  const { run, running, result, error, startedAt } = useDiagnosis('processes', () => getProcesses())

  return (
    <>
      <DiagnosisForm
        onSubmit={(e) => {
          e.preventDefault()
          run()
        }}
        label="Show processes"
        running={running}
        runningText="Loading the processes."
        error={error}
      />
      {result && (
        <>
          <Text size="sm" mb="xs">
            The {result.processes.length} processes with the most memory at{' '}
            {startedAt}. VyOS cuts off long names with a "+".
          </Text>
          <DataTable
            rows={result.processes}
            rowKey={({ id }) => String(id)}
            columns={columns}
            empty="No processes found."
          />
        </>
      )}
    </>
  )
}
