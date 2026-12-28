import { Text } from '@mantine/core'
import { useState } from 'react'
import DataTable, { type Column } from '../../components/DataTable'
import TextField from '../../components/TextField'
import DiagnosisForm from '../../components/diagnostics/DiagnosisForm'
import { useCheckedSubmit } from '../../hooks/useCheckedSubmit'
import { useDiagnosis } from '../../hooks/useDiagnosis'
import { getConnectionsOf, type AddressConnection } from '../../lib/diagnosticsApi'
import { ipAddressError } from '../../lib/fieldChecks'
import { compareNames, compareStrings } from '../../lib/sortable'

type Row = AddressConnection & { index: number }

const columns: Column<Row>[] = [
  { label: 'Source', render: ({ source }) => source, compare: (a, b) => compareNames(a.source, b.source), mono: true },
  {
    label: 'Destination',
    render: ({ destination }) => destination,
    compare: (a, b) => compareNames(a.destination, b.destination),
    mono: true,
  },
  { label: 'Source after NAT', render: ({ translatedSource }) => translatedSource, mono: true },
  { label: 'Destination after NAT', render: ({ translatedDestination }) => translatedDestination, mono: true },
  { label: 'Protocol', render: ({ protocol }) => protocol, compare: (a, b) => compareStrings(a.protocol, b.protocol) },
  { label: 'State', render: ({ state }) => state, compare: (a, b) => compareStrings(a.state, b.state) },
]

export default function ConnectionsPage() {
  const { run, running, input, result, error, startedAt } = useDiagnosis('connections', getConnectionsOf)
  const [address, setAddress] = useState(input?.address ?? '')
  const { submitted, onSubmit } = useCheckedSubmit(() => run({ address: address.trim() }))
  const family = input?.address.includes(':') ? 'IPv6' : 'IPv4'

  return (
    <>
      <DiagnosisForm
        onSubmit={onSubmit}
        label="Show connections"
        running={running}
        runningText="Loading the connections. This can take a while on a busy router."
        error={error}
      >
        <TextField
          label="Address"
          placeholder="192.168.1.20"
          hint="Of a device, a server or the router itself. Connections are also found by their address after NAT."
          value={address}
          onChange={setAddress}
          error={ipAddressError(address) ?? (submitted && !address.trim() && 'Enter an address.')}
          w={{ base: '100%', xs: 300 }}
        />
      </DiagnosisForm>
      {result?.tracked === 0 && (
        <Text size="sm">
          VyOS tracks no {family} connections at the moment. It only does so if something needs it, such as NAT or a
          firewall rule that looks at the state of connections.
        </Text>
      )}
      {result && result.tracked > 0 && (
        <>
          <Text size="sm" mb="xs">
            {input?.address}: {result.total.toLocaleString('en')} of {result.tracked.toLocaleString('en')} {family}{' '}
            connections at {startedAt}
            {result.total > result.connections.length && `, only ${result.connections.length} of them are shown`}
          </Text>
          <DataTable
            rows={result.connections.map((connection, index) => ({ ...connection, index }))}
            rowKey={({ index }) => String(index)}
            columns={columns}
            empty="No connections with this address."
          />
        </>
      )}
    </>
  )
}
