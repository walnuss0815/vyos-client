import { Alert, Anchor, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import TextField from '../../components/TextField'
import TextView from '../../components/TextView'
import DiagnosisForm from '../../components/diagnostics/DiagnosisForm'
import { useCheckedSubmit } from '../../hooks/useCheckedSubmit'
import { useDiagnosis } from '../../hooks/useDiagnosis'
import { ping } from '../../lib/diagnosticsApi'
import { numberError, targetError } from '../../lib/fieldChecks'

export default function PingPage() {
  const { run, running, input, result, error, startedAt } = useDiagnosis('ping', ping)
  const [target, setTarget] = useState(input?.target ?? '')
  const [count, setCount] = useState(String(input?.count ?? 3))
  const { submitted, onSubmit } = useCheckedSubmit(() => run({ target: target.trim(), count: Number(count) }))

  if (result?.available === false) {
    return (
      <Alert color="yellow" title="Ping isn't available">
        This version of VyOS has no ping in its API. Versions from 2026.11 on have it.{' '}
        <Anchor component={Link} to="/diagnostics/traceroute" inherit>
          Traceroute
        </Anchor>{' '}
        also shows whether a target answers.
      </Alert>
    )
  }

  return (
    <>
      <DiagnosisForm
        onSubmit={onSubmit}
        label="Ping"
        running={running}
        runningText={`Pinging ${input?.target}. If nothing answers, this takes ${9 + (input?.count ?? 0)} seconds or more.`}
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
        <TextField
          label="Packets"
          inputMode="numeric"
          value={count}
          onChange={setCount}
          error={numberError(count, 1, 10) ?? (submitted && !count.trim() && 'Enter a number from 1 to 10.')}
          w={{ base: '100%', xs: 90 }}
        />
      </DiagnosisForm>
      {result && (
        <>
          <Text size="sm" mb="xs">
            Ping to {input?.target} at {startedAt}
          </Text>
          <TextView label="Result">{result.output.trim()}</TextView>
        </>
      )}
    </>
  )
}
