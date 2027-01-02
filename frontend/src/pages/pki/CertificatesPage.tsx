import { Alert, Badge, Button, Checkbox, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import InfoTooltip from '../../components/InfoTooltip'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import OptionalFieldset from '../../components/OptionalFieldset'
import CertificateDownload, { type DownloadNotice } from '../../components/pki/CertificateDownload'
import ExpiryBadge from '../../components/pki/ExpiryBadge'
import GenerateForm from '../../components/pki/GenerateForm'
import PemField from '../../components/pki/PemField'
import PrivateKeyFields from '../../components/pki/PrivateKeyFields'
import RowAction from '../../components/RowAction'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import { usePKIExpiry } from '../../hooks/usePKIExpiry'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { descriptionError, ipAddressError, newNameError } from '../../lib/fieldChecks'
import { pemError } from '../../lib/pem'
import {
  blankCertificateFormValues,
  certificateFormToOps,
  certificateToFormValues,
  type PKICertificateFormValues,
} from '../../lib/pkiCertificateForm'
import { downloadProblem } from '../../lib/pkiDownload'
import { parsePKIConfig, pkiCertificatePath, pkiNameError } from '../../lib/pkiParse'
import { PKI_ACME_RSA_KEY_SIZES, type PKICertificate } from '../../lib/pkiTypes'
import type { Queued } from '../../lib/queuedRows'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

export default function CertificatesPage() {
  const { rows, loaded, isError } = useQueuedConfig('pki')
  const certificates = rows(
    (pki) => parsePKIConfig(pki).certificates,
    (cert) => pkiCertificatePath(cert.name),
  )
  const { certificates: expiry } = usePKIExpiry()
  const [form, setForm] = useState<{ certificate?: PKICertificate }>()
  const [generating, setGenerating] = useState(false)
  const [notice, setNotice] = useState<DownloadNotice>()
  // From the current row, so that it goes away once it is no longer true.
  const noticeRow = certificates.find(({ name }) => name === notice?.name)
  const noticeText = notice?.saved ?? (noticeRow && downloadProblem(noticeRow))

  const columns: Column<PKICertificate>[] = [
    { label: 'Name', render: (cert) => cert.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
    { label: 'Description', render: (cert) => cert.description },
    { label: 'ACME domains', render: (cert) => cert.acme.domainNames.join(', '), mono: true },
    {
      label: 'Expires',
      render: (cert) => expiry.get(cert.name)?.notAfter && <ExpiryBadge entry={expiry.get(cert.name)} />,
    },
  ]
  const addButtons = (
    <Group gap="xs">
      <Button variant="default" onClick={() => setGenerating(true)}>
        Generate certificate
      </Button>
      <Button onClick={() => setForm({})}>Add certificate</Button>
    </Group>
  )

  return (
    <>
      <AreaAction>{addButtons}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load PKI configuration.">
        {noticeText && (
          <Alert color={notice?.saved ? 'green' : 'yellow'} py="xs" mb="sm" role="status">
            {noticeText}
          </Alert>
        )}
        <DataTable
          rows={certificates}
          rowKey={(cert) => cert.name}
          columns={columns}
          badges={(cert) => (
            <>
              {cert.revoked && <Badge color="red">Revoked</Badge>}
              {cert.hasPrivateKey && <Badge color="gray">Private key</Badge>}
            </>
          )}
          actions={(certificate) => {
            const target = `certificate ${certificate.name}`
            return (
              <>
                {certificate.queued !== 'deleted' && (
                  <>
                    <CertificateDownload certificate={certificate} onNotice={setNotice} />
                    <RowAction kind="edit" target={target} onClick={() => setForm({ certificate })} />
                  </>
                )}
                <DeleteAction row={certificate} path={pkiCertificatePath(certificate.name)} target={target} />
              </>
            )
          }}
          empty="No certificates yet."
          emptyAction={addButtons}
        />
      </LoadState>

      {form && (
        <CertificateForm
          certificate={form.certificate}
          certificates={certificates}
          onClose={() => setForm(undefined)}
        />
      )}
      {generating && (
        <GenerateForm target="certificate" entries={certificates} onClose={() => setGenerating(false)} />
      )}
    </>
  )
}

interface CertificateFormProps {
  /** undefined = adding a new certificate. */
  certificate?: PKICertificate
  certificates: Queued<PKICertificate>[]
  onClose: () => void
}

function CertificateForm({ certificate, certificates, onClose }: CertificateFormProps) {
  const [nameInput, setNameInput] = useState(certificate?.name ?? '')
  const [values, setValues] = useState(
    certificate ? certificateToFormValues(certificate) : blankCertificateFormValues(),
  )

  const name = nameInput.trim()
  const ops = certificateFormToOps(name, certificate, values)

  const { acmeDomainNames, acmeEmail, acmeListenAddress, acmeRsaKeySize, acmeUrl } = values
  const usesAcme =
    acmeDomainNames.length > 0 || [acmeEmail, acmeListenAddress, acmeRsaKeySize, acmeUrl].some((text) => text.trim())

  const update = (changed: Partial<PKICertificateFormValues>) => setValues((v) => ({ ...v, ...changed }))

  function emailError(submitted: boolean) {
    const email = acmeEmail.trim()
    if (!email) return submitted && usesAcme && 'Enter an email address.'
    return !/^[^\s@]+@([^\s@.,]+\.)+[^\s@.,]{2,}$/.test(email) && 'Enter an address like admin@example.com.'
  }

  return (
    <FormDrawer
      title={certificate ? `Edit certificate ${name}` : 'Add certificate'}
      dirty={certificate ? ops.length > 0 : name !== '' || ops[0].path.length > 3}
      onSubmit={() =>
        queueChanges(ops, { kind: certificate ? 'changed' : 'new', text: `certificate ${name}` })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!certificate}
            data-autofocus={certificate ? undefined : true}
            locked={!!certificate}
            value={nameInput}
            onChange={setNameInput}
            error={!certificate && (submitted || name) && (newNameError(name, certificates) ?? pkiNameError(name))}
          />
          <TextField
            label="Description"
            data-autofocus={certificate ? true : undefined}
            value={values.description}
            onChange={(description) => update({ description })}
            error={descriptionError(values.description)}
          />
          <PemField
            label="Certificate"
            value={values.certificate}
            onChange={(value) => update({ certificate: value })}
            error={pemError(values.certificate, 'certificate')}
          />
          <PrivateKeyFields
            values={values}
            onChange={update}
            isSet={!!certificate?.hasPrivateKey}
            path={pkiCertificatePath(name, 'private', 'key')}
          />
          <Group gap={4}>
            <Checkbox label="Revoked" checked={values.revoked} onChange={(e) => update({ revoked: e.target.checked })} />
            <InfoTooltip text="Only a mark on this router. Services learn about it from the revocation list of the CA that signed it: create a new one there after the commit." />
          </Group>

          <OptionalFieldset legend="Request it automatically (ACME)" empty={!usesAcme}>
            <Stack gap="xs">
              <Text size="xs" c="dimmed">
                VyOS requests the certificate during the commit and renews it later, instead of using a pasted one. For
                that, port 80 of the router has to be free, and reachable from the internet under each of the domains.
              </Text>
              <ListField
                label="Domains"
                required
                placeholder="vyos.example.com"
                value={acmeDomainNames}
                onChange={(value) => update({ acmeDomainNames: value })}
                check={(value) =>
                  /^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(value)
                    ? undefined
                    : 'Enter a domain like vyos.example.com, without a wildcard.'
                }
                error={submitted && usesAcme && acmeDomainNames.length === 0 && 'Enter at least one domain.'}
              />
              <TextField
                label="Email"
                required
                placeholder="admin@example.com"
                value={acmeEmail}
                onChange={(value) => update({ acmeEmail: value })}
                error={emailError(submitted)}
                hint="For the account at the certificate authority."
              />
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Listen address"
                  placeholder="all"
                  value={acmeListenAddress}
                  onChange={(value) => update({ acmeListenAddress: value })}
                  // A link-local address can name its interface: fe80::1%eth0.
                  error={ipAddressError(acmeListenAddress.replace(/%.*/, ''))}
                  hint="The address of the router on which it answers the certificate authority."
                />
                <SelectField
                  label="RSA key size"
                  options={PKI_ACME_RSA_KEY_SIZES}
                  empty="Default (2048)"
                  value={acmeRsaKeySize}
                  onChange={(value) => update({ acmeRsaKeySize: value })}
                />
              </SimpleGrid>
              <TextField
                label="Server"
                placeholder="Let's Encrypt"
                value={acmeUrl}
                onChange={(value) => update({ acmeUrl: value })}
                error={
                  acmeUrl.trim() &&
                  !(/^https?:\/\//.test(acmeUrl.trim()) && URL.canParse(acmeUrl.trim())) &&
                  'Enter an address that starts with https://.'
                }
                hint="The directory address of another certificate authority, or of a test server."
              />
            </Stack>
          </OptionalFieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}
