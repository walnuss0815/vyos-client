import { Alert, Badge, Button } from '@mantine/core'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import type { Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import EntryPage from '../../components/EntryPage'
import FilteredTable from '../../components/FilteredTable'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import DnsRecordForm, { ForwardedAlert } from '../../components/service/DnsRecordForm'
import { useDnsRecords } from '../../hooks/useDnsRecords'
import {
  describeDnsRecord,
  dnsRecordPath,
  dnsRecordTitle,
  fullRecordName,
  ownDomainPath,
  type DnsRecord,
} from '../../lib/dnsRecordForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames, compareNumbers, compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const columns: Column<DnsRecord>[] = [
  {
    label: 'Name',
    render: fullRecordName,
    compare: (a, b) => compareNames(fullRecordName(a), fullRecordName(b)) || compareStrings(a.type, b.type),
    mono: true,
  },
  { label: 'Type', render: ({ type }) => type.toUpperCase(), compare: (a, b) => compareStrings(a.type, b.type) },
  {
    label: 'Value',
    render: describeDnsRecord,
    compare: (a, b) => compareNames(describeDnsRecord(a), describeDnsRecord(b)),
    mono: true,
  },
  {
    label: 'TTL',
    render: ({ ttl }) => `${ttl || 300}\u00a0s`,
    compare: (a, b) => compareNumbers(Number(a.ttl || 300), Number(b.ttl || 300)),
  },
]

export default function DnsDomainPage() {
  const { name = '' } = useParams()
  const { domains, records, forwarded, loaded, isError } = useDnsRecords()
  const [form, setForm] = useState<{ record?: DnsRecord }>()
  const path = ownDomainPath(name)
  const domain = domains.find((row) => row.name === name)
  const own = records.filter((record) => record.domain === name)
  const addButton = <Button onClick={() => setForm({})}>Add record</Button>

  /** VyOS keeps a domain without records, and answers that none of its names
   * exists. So it goes with the last one. */
  function deletePath(record: Queued<DnsRecord>) {
    const isLast = own.every((other) => other === record || other.queued === 'deleted')
    const isNew = record.queued === 'new'
    return isLast && !isNew && record.queued !== 'deleted' ? path : dnsRecordPath(record)
  }

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <EntryPage
        back={{ to: '/service/dns-forwarding/records', label: 'Own Records' }}
        kind="own domain"
        name={name}
        row={domain}
        path={path}
        badges={domain?.disabled && <Badge color="gray">Disabled</Badge>}
        actions={
          domain && (
            <Button
              variant="default"
              aria-label={`${domain.disabled ? 'Enable' : 'Disable'} own domain ${name}`}
              onClick={() =>
                queueChanges([{ op: domain.disabled ? 'delete' : 'set', path: [...path, 'disable'] }], {
                  kind: 'changed',
                  text: `own domain ${name}: ${domain.disabled ? 'enable' : 'disable'}`,
                })
              }
            >
              {domain.disabled ? 'Enable' : 'Disable'}
            </Button>
          )
        }
      >
        {(row) => (
          <Section
            title="Records"
            help="The router answers for the whole domain itself. Names without a record here don't exist for your devices, even if they do on the internet."
            action={addButton}
          >
            {forwarded.includes(name) && <ForwardedAlert domain={name} />}
            {row.answers && own.every((record) => record.queued === 'deleted') && row.queued !== 'deleted' && (
              <Alert color="yellow" mb="xs" py="xs">
                Without records, no name of this domain exists for your devices. Add one, or delete the domain.
              </Alert>
            )}
            <FilteredTable
              rows={own}
              rowKey={(record) => `${record.type} ${record.name}`}
              columns={columns}
              filterBy={(record) => [fullRecordName(record), record.type, describeDnsRecord(record)]}
              filterPlaceholder="Name, type or address"
              badges={(record) => record.disabled && <Badge color="gray">Disabled</Badge>}
              actions={(record) => {
                const target = dnsRecordTitle(record)
                return (
                  <>
                    {record.queued !== 'deleted' && (
                      <RowAction kind="edit" target={target} onClick={() => setForm({ record })} />
                    )}
                    <DisableAction row={record} path={dnsRecordPath(record)} target={target} />
                    <DeleteAction row={record} path={deletePath(record)} target={target} />
                  </>
                )
              }}
              empty="No records yet."
              emptyAction={addButton}
            />
          </Section>
        )}
      </EntryPage>
      {form && (
        <DnsRecordForm
          record={form.record}
          domain={name}
          domains={domains}
          records={records}
          forwarded={forwarded}
          onClose={() => setForm(undefined)}
        />
      )}
    </LoadState>
  )
}
