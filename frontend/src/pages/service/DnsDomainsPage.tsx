import { Anchor, Badge, Button, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DeleteAction from '../../components/DeleteAction'
import EmptyState from '../../components/EmptyState'
import FilteredTable from '../../components/FilteredTable'
import LoadState from '../../components/LoadState'
import type { Column } from '../../components/DataTable'
import DnsRecordForm from '../../components/service/DnsRecordForm'
import { useDnsRecords } from '../../hooks/useDnsRecords'
import { ownDomainPath, type OwnDomain } from '../../lib/dnsRecordForm'
import { keptEntries } from '../../lib/formFields'
import { compareNumbers, compareStrings } from '../../lib/sortable'

type Row = OwnDomain & { records: number }

const columns: Column<Row>[] = [
  {
    label: 'Domain',
    render: ({ name }) => (
      <Anchor component={Link} to={`/service/dns-forwarding/records/${encodeURIComponent(name)}`} inherit>
        {name}
      </Anchor>
    ),
    compare: (a, b) => compareStrings(a.name, b.name),
    mono: true,
  },
  { label: 'Records', render: ({ records }) => records, compare: (a, b) => compareNumbers(a.records, b.records) },
]

export default function DnsDomainsPage() {
  const { dnsForwarding, domains, records, forwarded, loaded, isError } = useDnsRecords()
  const [adding, setAdding] = useState(false)

  const counts = new Map<string, number>()
  for (const { domain } of keptEntries(records)) counts.set(domain, (counts.get(domain) ?? 0) + 1)

  const addButton = <Button onClick={() => setAdding(true)}>Add record</Button>

  return (
    <>
      {dnsForwarding.enabled && (
        <AreaAction>
          {addButton}
        </AreaAction>
      )}

      <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
        {dnsForwarding.enabled ? (
          <>
            <FilteredTable
              rows={domains.map((domain) => ({ ...domain, records: counts.get(domain.name) ?? 0 }))}
              rowKey={(domain) => domain.name}
              columns={columns}
              filterBy={(domain) => [domain.name]}
              filterPlaceholder="Domain"
              badges={(domain) => domain.disabled && <Badge color="gray">Disabled</Badge>}
              actions={(domain) => (
                <DeleteAction row={domain} path={ownDomainPath(domain.name)} target={`own domain ${domain.name}`} />
              )}
              empty="No own domains yet. The first record adds one."
              emptyAction={addButton}
            />
            {!dnsForwarding.ignoreHostsFile && (
              <Text size="xs" c="dimmed" mt="xs">
                The router also answers for the static host names under{' '}
                <Anchor component={Link} to="/system/general" inherit>
                  System &gt; General
                </Anchor>{' '}
                and for the devices of the{' '}
                <Anchor component={Link} to="/service/dhcp-server/networks" inherit>
                  DHCP server
                </Anchor>
                , if that adds their names to the router. They are used instead of a record with the same name.
              </Text>
            )}
          </>
        ) : (
          <EmptyState>
            DNS forwarding is off.{' '}
            <Anchor component={Link} to="/service/dns-forwarding/settings" inherit>
              Switch it on
            </Anchor>{' '}
            first.
          </EmptyState>
        )}
      </LoadState>

      {adding && (
        <DnsRecordForm domains={domains} records={records} forwarded={forwarded} onClose={() => setAdding(false)} />
      )}
    </>
  )
}
