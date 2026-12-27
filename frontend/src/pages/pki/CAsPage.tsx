import { Badge, Button, Checkbox, Group, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntriesField from '../../components/EntriesField'
import FormDrawer from '../../components/FormDrawer'
import InfoTooltip from '../../components/InfoTooltip'
import LoadState from '../../components/LoadState'
import ExpiryBadge from '../../components/pki/ExpiryBadge'
import PemField from '../../components/pki/PemField'
import PrivateKeyFields from '../../components/pki/PrivateKeyFields'
import RowAction from '../../components/RowAction'
import TextField from '../../components/TextField'
import { usePKIExpiry } from '../../hooks/usePKIExpiry'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
import { pemError } from '../../lib/pem'
import { blankCAFormValues, caFormToOps, caToFormValues, type PKICAFormValues } from '../../lib/pkiCAForm'
import { parsePKIConfig, pkiCAPath, pkiNameError } from '../../lib/pkiParse'
import type { PKICertificateAuthority } from '../../lib/pkiTypes'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

export default function CAsPage() {
  const { rows, loaded, isError } = useQueuedConfig('pki')
  const cas = rows(
    (pki) => parsePKIConfig(pki).cas,
    (ca) => pkiCAPath(ca.name),
  )
  const { cas: expiry } = usePKIExpiry()
  const [form, setForm] = useState<{ ca?: PKICertificateAuthority }>()

  const columns: Column<PKICertificateAuthority>[] = [
    { label: 'Name', render: (ca) => ca.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
    { label: 'Description', render: (ca) => ca.description },
    { label: 'Revocation lists', render: (ca) => ca.crls.length || 'none' },
    { label: 'Expires', render: (ca) => expiry.get(ca.name)?.notAfter && <ExpiryBadge entry={expiry.get(ca.name)} /> },
  ]
  const addButton = <Button onClick={() => setForm({})}>Add CA</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load PKI configuration.">
        <DataTable
          rows={cas}
          rowKey={(ca) => ca.name}
          columns={columns}
          badges={(ca) => (
            <>
              {ca.revoked && <Badge color="red">Revoked</Badge>}
              {ca.hasPrivateKey && <Badge color="gray">Private key</Badge>}
            </>
          )}
          actions={(ca) => {
            const target = `CA ${ca.name}`
            return (
              <>
                {ca.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setForm({ ca })} />}
                <DeleteAction row={ca} path={pkiCAPath(ca.name)} target={target} />
              </>
            )
          }}
          empty="No certificate authorities yet."
          emptyAction={addButton}
        />
      </LoadState>

      {form && <CAForm ca={form.ca} cas={cas} onClose={() => setForm(undefined)} />}
    </>
  )
}

interface CAFormProps {
  /** undefined = adding a new CA. */
  ca?: PKICertificateAuthority
  cas: Queued<PKICertificateAuthority>[]
  onClose: () => void
}

function CAForm({ ca, cas, onClose }: CAFormProps) {
  const [nameInput, setNameInput] = useState(ca?.name ?? '')
  const [values, setValues] = useState(ca ? caToFormValues(ca) : blankCAFormValues())

  const name = nameInput.trim()
  const ops = caFormToOps(name, ca, values)

  const update = (changed: Partial<PKICAFormValues>) => setValues((v) => ({ ...v, ...changed }))

  return (
    <FormDrawer
      title={ca ? `Edit CA ${name}` : 'Add CA'}
      dirty={ca ? ops.length > 0 : name !== '' || ops[0].path.length > 3 || values.crls.length > 0}
      onSubmit={() => queueChanges(ops, { kind: ca ? 'changed' : 'new', text: `CA ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!ca}
            data-autofocus={ca ? undefined : true}
            disabled={!!ca}
            value={nameInput}
            onChange={setNameInput}
            error={!ca && (submitted || name) && (newNameError(name, cas) ?? pkiNameError(name))}
          />
          <TextField
            label="Description"
            data-autofocus={ca ? true : undefined}
            value={values.description}
            onChange={(description) => update({ description })}
            error={descriptionError(values.description)}
          />
          <PemField
            label="Certificate"
            value={values.certificate}
            onChange={(certificate) => update({ certificate })}
            error={pemError(values.certificate, 'certificate')}
          />
          <PrivateKeyFields
            values={values}
            onChange={update}
            isSet={!!ca?.hasPrivateKey}
            path={pkiCAPath(name, 'private', 'key')}
          />
          <EntriesField
            legend="Revocation lists (CRL)"
            entryName="revocation list"
            entries={values.crls.map((crl) => ({ crl }))}
            onChange={(entries) => update({ crls: entries.map(({ crl }) => crl) })}
            blank={() => ({ crl: '' })}
          >
            {({ crl }, updateEntry) => (
              <PemField
                label="Revocation list"
                required
                rows={3}
                value={crl}
                onChange={(crl) => updateEntry({ crl })}
                error={submitted && !crl.trim() ? 'Paste the list, or remove it.' : pemError(crl, 'crl')}
              />
            )}
          </EntriesField>
          <Group gap={4}>
            <Checkbox
              label="Trusted by the whole router"
              checked={values.systemInstall}
              onChange={(e) => update({ systemInstall: e.target.checked })}
            />
            <InfoTooltip text="Everything on the router then accepts certificates from this CA, not only the services that name it." />
          </Group>
          <Group gap={4}>
            <Checkbox label="Revoked" checked={values.revoked} onChange={(e) => update({ revoked: e.target.checked })} />
            <InfoTooltip text="Only marks it on this router. It does not tell anyone else." />
          </Group>
        </Stack>
      )}
    </FormDrawer>
  )
}
