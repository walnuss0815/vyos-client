import { Alert, NativeSelect, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { usePKIExpiry } from '../../hooks/usePKIExpiry'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { newNameError, numberError } from '../../lib/fieldChecks'
import { altNameError, BROWSER_MAX_DAYS, commonNameError, generatedToOps, signingProblem } from '../../lib/pkiGenerateForm'
import { parsePKIConfig, pkiCAPath, pkiNameError } from '../../lib/pkiParse'
import type { Queued } from '../../lib/queuedRows'
import { generateCertificate, type PKICertificateKind, type PKIKeyType } from '../../lib/vyosApi'
import { queueChanges, usePendingChangesStore } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import LoadError from '../LoadError'
import SelectField from '../SelectField'
import TextField from '../TextField'

interface GenerateFormProps {
  target: 'CA' | 'certificate'
  /** The existing entries. */
  entries: Queued<{ name: string }>[]
  onClose: () => void
}

/** The drawer that creates a CA or a certificate with a new key. The backend
 * makes them, and they are queued like pasted ones. */
export default function GenerateForm({ target, entries, onClose }: GenerateFormProps) {
  const { rows } = useQueuedConfig('pki')
  const changes = usePendingChangesStore((s) => s.changes)
  const { cas: expiry, isError } = usePKIExpiry()
  const [now] = useState(() => Date.now())

  const isCA = target === 'CA'
  const [initial] = useState({
    name: '',
    kind: (isCA ? 'ca' : 'server') as PKICertificateKind,
    signWith: '',
    commonName: '',
    /** Undefined as long as they follow the common name. */
    altNames: undefined as string[] | undefined,
    days: isCA ? '3650' : String(BROWSER_MAX_DAYS),
    keyType: 'ec-p256' as PKIKeyType,
  })
  const [values, setValues] = useState(initial)
  const update = (changed: Partial<typeof values>) => setValues((v) => ({ ...v, ...changed }))

  const name = values.name.trim()
  const commonName = values.commonName.trim()
  const days = Number(values.days)
  // Browsers only look at the alternative names.
  const suggested = values.kind === 'server' && commonName && !altNameError(commonName) ? [commonName] : []
  const altNames = values.altNames ?? suggested

  const signers = rows(
    (pki) => parsePKIConfig(pki).cas,
    (ca) => pkiCAPath(ca.name),
  ).flatMap((ca) => {
    const entry = expiry.get(ca.name)
    let problem = signingProblem(ca, entry, changes)
    if (!problem && isCA && entry && !entry.signsCAs) problem = 'It may only sign certificates, no other CAs.'
    // Nothing is known about it while that loads.
    return problem || entry ? [{ name: ca.name, problem }] : []
  })

  const signerExpiry = expiry.get(values.signWith)?.notAfter
  const warnings = [
    signerExpiry &&
      now + days * 86_400_000 > Date.parse(signerExpiry) &&
      `${values.signWith} expires on ${new Date(signerExpiry).toLocaleDateString()}, so this ${target} will expire then too.`,
    values.kind === 'server' &&
      days > BROWSER_MAX_DAYS &&
      `Some browsers refuse server certificates that are valid for more than ${BROWSER_MAX_DAYS} days.`,
  ].filter(Boolean)

  async function submit() {
    const generated = await generateCertificate({
      kind: values.kind,
      commonName,
      altNames: isCA ? [] : altNames,
      days,
      keyType: values.keyType,
      signWith: values.signWith || undefined,
    })
    return () =>
      queueChanges(generatedToOps(values.kind, name, generated), { kind: 'new', text: `${target} ${name}` })
  }

  return (
    <FormDrawer title={`Generate ${target}`} dirty={values !== initial} onSubmit={submit} onClose={onClose}>
      {(submitted) => (
        <Stack gap="sm">
          {isError && <LoadError>Failed to load which CAs can sign.</LoadError>}
          <TextField
            label="Name"
            required
            data-autofocus
            value={values.name}
            onChange={(name) => update({ name })}
            error={(submitted || name) && (newNameError(name, entries) ?? pkiNameError(name))}
            hint="What it is called on the router."
          />
          {!isCA && (
            <SelectField
              label="For"
              value={values.kind}
              onChange={(kind) => update({ kind: kind as PKICertificateKind })}
              options={['server', 'client']}
              labels={{ server: 'Server', client: 'Client' }}
              hint="A server is a website or this router as VPN server. A client signs in with its certificate."
            />
          )}
          <NativeSelect
            label="Signed by"
            value={values.signWith}
            onChange={(e) => update({ signWith: e.target.value })}
            data={[
              { value: '', label: 'Itself (self-signed)' },
              ...signers.map(({ name, problem }) => ({
                value: name,
                label: problem ? `${name}: ${problem}` : name,
                disabled: !!problem,
              })),
            ]}
          />
          <TextField
            label="Common name"
            required
            placeholder={isCA ? 'Home CA' : 'vpn.example.com'}
            value={values.commonName}
            onChange={(commonName) => update({ commonName })}
            error={commonNameError(commonName) ?? (submitted && !commonName && 'Enter a common name.')}
            hint="Who it belongs to, as others see it in the certificate."
          />
          {!isCA && (
            <ListField
              label="Alternative names"
              placeholder="vpn.example.com, 192.0.2.1"
              value={altNames}
              onChange={(altNames) => update({ altNames })}
              check={altNameError}
              hint="All names and addresses under which a server is reached. Browsers ignore the common name."
            />
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Days"
              required
              value={values.days}
              onChange={(days) => update({ days })}
              error={values.days.trim() ? numberError(values.days, 1, 36500) : 'Enter a number of days.'}
              hint="How long it is valid, from now on."
            />
            <SelectField
              label="Key"
              value={values.keyType}
              onChange={(keyType) => update({ keyType: keyType as PKIKeyType })}
              options={['ec-p256', 'rsa-2048', 'rsa-4096']}
              labels={{
                'ec-p256': 'EC P-256',
                'rsa-2048': 'RSA 2048, for old devices',
                'rsa-4096': 'RSA 4096, slow to create',
              }}
            />
          </SimpleGrid>
          {warnings.map((warning) => (
            <Alert key={String(warning)} color="yellow" py="xs">
              {warning}
            </Alert>
          ))}
        </Stack>
      )}
    </FormDrawer>
  )
}
