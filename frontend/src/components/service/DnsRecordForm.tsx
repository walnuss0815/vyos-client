import { Alert, Anchor, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useOps } from '../../hooks/useOps'
import {
  BLANK_DNS_RECORD,
  canBeWildcard,
  DNS_RECORD_TYPES,
  dnsRecordTitle,
  dnsRecordToOps,
  fullRecordName,
  ownDomainError,
  recordNameError,
  type DnsRecord,
  type DnsRecordType,
  type DnsRecordValues,
  type OwnDomain,
} from '../../lib/dnsRecordForm'
import { numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import FormDrawer from '../FormDrawer'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import DnsRecordFields from './DnsRecordFields'

const TYPES: Record<DnsRecordType, string> = {
  a: 'The IPv4 address of a name.',
  aaaa: 'The IPv6 address of a name.',
  cname: 'Another name for something. It must not have other records.',
  mx: 'The mail servers of a domain.',
  txt: 'Any text, such as a proof that a domain is yours.',
  srv: 'The servers and ports of a service, for a name like _sip._udp.',
  ns: 'Other name servers that are responsible for a part of the domain.',
  ptr: 'The name of an address. For 192.0.2.10, the domain is 2.0.192.in-addr.arpa and the name 10.',
  spf: 'Outdated: mail servers only read a TXT record with this text.',
  naptr: 'Rules to find a service, mostly for phone systems.',
}

const ITSELF = 'The domain itself'
const ALL_OTHERS = 'All other names'

interface DnsRecordFormProps {
  /** undefined = adding a new record. */
  record?: DnsRecord
  /** The domain to add it to. Left out if it can be chosen. */
  domain?: string
  domains: Queued<OwnDomain>[]
  /** Those of all domains. */
  records: Queued<DnsRecord>[]
  /** The domains that other name servers answer. */
  forwarded: string[]
  onClose: () => void
}

/** The drawer to add or edit a record, and with it a new domain. */
export default function DnsRecordForm({ record, domain, domains, records, forwarded, onClose }: DnsRecordFormProps) {
  const [initialDomain] = useState(() => record?.domain ?? domain ?? (domains.length === 1 ? domains[0].name : ''))
  const [domainInput, setDomainInput] = useState(initialDomain)
  const [typeName, setTypeName] = useState(record?.type.toUpperCase() ?? 'A')
  const [place, setPlace] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [values, setValues] = useState<DnsRecordValues>(record ?? BLANK_DNS_RECORD)

  const type = typeName.toLowerCase() as DnsRecordType
  const name = place === ITSELF ? '@' : place === ALL_OTHERS ? 'any' : nameInput.trim()
  const target = record ?? { domain: domainInput.trim(), type, name }
  const fullName = fullRecordName(target)
  const { ops, hasField } = useOps(
    () => dnsRecordToOps(target, record, values),
    (clean) => setValues((v) => clean(v, record)),
  )
  const known = domains.find((other) => other.name === target.domain)
  const isNewDomain = target.domain !== '' && !known && !ownDomainError(target.domain)

  function domainError(submitted: boolean) {
    if (!target.domain) return submitted && 'Enter a domain.'
    if (known?.queued === 'deleted') return `Commit the deletion of ${known.name} before you use the name again.`
    return !known && ownDomainError(target.domain)
  }

  function nameError(submitted: boolean) {
    if (!name) return submitted && 'Enter a name.'
    const error = !place && recordNameError(name, type)
    if (error) return error
    const existing = records.find(
      (other) => other.domain === target.domain && other.type === type && other.name === name,
    )
    if (existing?.queued === 'deleted') return `Commit the deletion of ${fullName} before you use the name again.`
    if (existing) return `There is already a record of this type for ${fullName}. Edit that one.`
  }

  function changeType(next: string) {
    setTypeName(next)
    if (place === ALL_OTHERS && !canBeWildcard(next.toLowerCase() as DnsRecordType)) setPlace('')
  }

  // A name can have an IPv4 and an IPv6 address.
  const hostNames = [
    ...new Set(
      records
        .filter((other) => canBeWildcard(other.type) && other.name !== 'any' && other.queued !== 'deleted')
        .map(fullRecordName),
    ),
  ]

  return (
    <FormDrawer
      title={record ? `Edit ${dnsRecordTitle(record)}` : 'Add record'}
      dirty={
        record
          ? ops.length > 0
          : domainInput !== initialDomain || nameInput !== '' || place !== '' || values !== BLANK_DNS_RECORD
      }
      onSubmit={() => queueChanges(ops, { kind: record ? 'changed' : 'new', text: dnsRecordTitle(target) })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {record ? (
            <TextField label="Name" disabled value={fullName} onChange={() => {}} />
          ) : (
            <>
              <SuggestField
                label="Domain"
                required
                disabled={domain !== undefined}
                data-autofocus={initialDomain ? undefined : true}
                placeholder="home.example.com"
                suggestions={domains.map((other) => other.name)}
                value={domainInput}
                onChange={setDomainInput}
                error={domainError(submitted)}
              />
              {isNewDomain && place !== ITSELF && !forwarded.includes(target.domain) && (
                <Alert py="xs">
                  The router then answers for all of {target.domain}: names without a record here don't exist for your
                  devices, even if they do on the internet. For a single name, enter it completely as the domain and
                  choose "{ITSELF}".
                </Alert>
              )}
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SelectField
                  label="Record for"
                  options={canBeWildcard(type) ? [ITSELF, ALL_OTHERS] : [ITSELF]}
                  empty="One name"
                  value={place}
                  onChange={setPlace}
                  hint="All other names are those without any record of their own, also with several parts."
                  // With a name, its field shows the error.
                  error={place && nameError(submitted)}
                />
                {!place && (
                  <TextField
                    label="Name"
                    required
                    data-autofocus={initialDomain ? true : undefined}
                    placeholder="nas"
                    value={nameInput}
                    onChange={setNameInput}
                    error={nameError(submitted)}
                    description={name && target.domain ? `Devices ask for ${fullName}` : 'Without the domain'}
                    inputWrapperOrder={['label', 'input', 'description', 'error']}
                  />
                )}
              </SimpleGrid>
              <SelectField
                label="Type"
                options={DNS_RECORD_TYPES.filter((other) => other !== 'a').map((other) => other.toUpperCase())}
                empty="A"
                value={type === 'a' ? '' : typeName}
                onChange={(next) => changeType(next || 'A')}
                description={TYPES[type]}
                inputWrapperOrder={['label', 'input', 'description', 'error']}
              />
            </>
          )}
          {forwarded.includes(target.domain) && <ForwardedAlert domain={target.domain} />}
          <DnsRecordFields
            // The entries of one type are no entries of another.
            key={type}
            type={type}
            hostNames={hostNames}
            values={values}
            update={(key, value) => setValues((v) => ({ ...v, [key]: value }))}
            submitted={submitted}
            hasField={hasField}
          />
          <TextField
            label="Remembered for (seconds)"
            inputMode="numeric"
            placeholder="300"
            value={values.ttl}
            onChange={(ttl) => setValues((v) => ({ ...v, ttl }))}
            error={numberError(values.ttl, 0, 2147483647)}
            hint="The TTL: how long devices use the answer before they ask again."
          />
          <CheckField
            label="Disable this record"
            value={values.disabled}
            onChange={(disabled) => setValues((v) => ({ ...v, disabled }))}
            hint="The name then doesn't exist. For the answers from the internet, disable the whole domain."
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

/** For a domain that is forwarded too: VyOS accepts it, but never looks at the
 * records. */
export function ForwardedAlert({ domain }: { domain: string }) {
  return (
    <Alert color="yellow" py="xs">
      The records of {domain} are not used, because it is also a forwarded domain. Delete it there, under{' '}
      <Anchor component={Link} to="/service/dns-forwarding/settings" inherit>
        Settings
      </Anchor>
      .
    </Alert>
  )
}
