import { Text } from '@mantine/core'
import { useState } from 'react'
import DataTable, { type Column } from '../../components/DataTable'
import TextField from '../../components/TextField'
import DiagnosisForm from '../../components/diagnostics/DiagnosisForm'
import { useCheckedSubmit } from '../../hooks/useCheckedSubmit'
import { useDiagnosis } from '../../hooks/useDiagnosis'
import { traceroute, type Hop } from '../../lib/diagnosticsApi'
import { targetError } from '../../lib/fieldChecks'

const columns: Column<Hop>[] = [
  { label: 'Hop', render: ({ number }) => number, fixed: true },
  { label: 'Host', render: ({ host }) => host || 'No answer', mono: true },
  { label: 'Time', render: ({ milliseconds }) => milliseconds !== undefined && `${milliseconds.toFixed(1)} ms` },
]

export default function TraceroutePage() {
  const { run, running, input, result, error, startedAt } = useDiagnosis('traceroute', traceroute)
  const [target, setTarget] = useState(input?.target ?? '')
  const { submitted, onSubmit } = useCheckedSubmit(() => run({ target: target.trim() }))

  return (
    <>
      <DiagnosisForm
        onSubmit={onSubmit}
        label="Trace route"
        running={running}
        runningText={`Tracing the route to ${input?.target}. This takes 6 seconds or more, and minutes if the name servers of the router don't answer.`}
        error={error}
      >
        <TextField
          label="Target"
          placeholder="192.0.2.1 or example.com"
          value={target}
          onChange={setTarget}
          error={targetError(target) ?? (submitted && !target.trim() && 'Enter an address or a name.')}
          w={{ base: '100%', xs: 300 }}
        />
      </DiagnosisForm>
      {result && (
        <>
          <Text size="sm" mb="xs">
            Route to {input?.target} at {startedAt}
          </Text>
          <DataTable
            rows={result.hops}
            rowKey={({ number }) => String(number)}
            columns={columns}
            empty="Nothing answered, neither the target nor a router on the way to it."
          />
          {result.hops.at(-1)?.host === '' && (
            <Text size="sm" c="dimmed" mt="xs">
              The target didn't answer. It can still be reachable: some hosts and firewalls ignore these packets.
            </Text>
          )}
        </>
      )}
    </>
  )
}
