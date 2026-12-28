import { useQuery } from '@tanstack/react-query'
import { useOnRequest } from '../../hooks/useOnRequest'
import { compareNames } from '../../lib/sortable'
import { getSshBlocked, getSshHostKeys, type SshHostKey } from '../../lib/vyosApi'
import DataTable, { type Column } from '../DataTable'
import FilteredTable from '../FilteredTable'
import LoadButton from '../LoadButton'
import LoadState from '../LoadState'
import Section from '../Section'

const keyColumns: Column<SshHostKey>[] = [
  { label: 'Type', render: ({ type, bits }) => `${type} (${bits} bits)` },
  { label: 'Fingerprint', render: ({ fingerprint }) => fingerprint, mono: true },
]

/** Only for a running SSH server. */
export function SshHostKeys() {
  // Loaded once: they stay the same as long as the router isn't reinstalled.
  const { data, isError } = useQuery({ queryKey: ['ssh-host-keys'], queryFn: getSshHostKeys, staleTime: Infinity })

  return (
    <Section
      title="Host keys"
      help="At the first login, SSH shows the fingerprint of one of these keys. If it is the same, you are really connected to this router."
    >
      <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the host keys.">
        <DataTable
          rows={data?.keys ?? []}
          rowKey={({ fingerprint }) => fingerprint}
          columns={keyColumns}
          empty="No host keys found."
        />
      </LoadState>
    </Section>
  )
}

const addressColumns: Column<string>[] = [
  { label: 'Address', render: (address) => address, compare: compareNames, mono: true },
]

/** Only for a running SSH server with dynamic protection. */
export function SshBlocked() {
  const blocked = useOnRequest(['ssh-blocked'], getSshBlocked)

  return (
    <Section
      title="Blocked addresses"
      help="Addresses with too many failed logins. The block ends by itself after a while."
      action={<LoadButton query={blocked} label="Show blocked addresses" error="Failed to load the blocked addresses." />}
    >
      {blocked.data && (
        <FilteredTable
          rows={blocked.data.addresses}
          rowKey={(address) => address}
          columns={addressColumns}
          filterBy={(address) => [address]}
          filterPlaceholder="Part of an address"
          empty="No address is blocked now."
        />
      )}
    </Section>
  )
}
