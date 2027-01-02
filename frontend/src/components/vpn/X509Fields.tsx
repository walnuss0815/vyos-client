import { SimpleGrid, Stack } from '@mantine/core'
import { usePkiNames } from '../../hooks/usePkiNames'
import type { X509Values } from '../../lib/vpnAuthForm'
import IssuerNote from '../IssuerNote'
import ListField from '../ListField'
import SecretField from '../SecretField'
import SelectField from '../SelectField'

const HINT = 'From PKI. Only certificates with their private key are listed.'

interface CertificateFieldProps {
  value: string
  onChange: (value: string) => void
  submitted: boolean
}

/** A certificate that proves who the router is. */
export function CertificateField({ value, onChange, submitted }: CertificateFieldProps) {
  const { certificates } = usePkiNames()
  return (
    <SelectField
      label="Certificate"
      required
      options={certificates}
      empty={certificates.length > 0 ? 'Choose a certificate' : 'No certificate yet'}
      value={value}
      onChange={onChange}
      error={submitted && !value && 'Choose a certificate. Add one under PKI first if there is none.'}
      hint={HINT}
    />
  )
}

interface X509FieldsProps {
  value: X509Values
  onChange: (value: X509Values) => void
  /** The full config path of the node with the certificate. */
  path: string[]
  submitted: boolean
  /** What the CAs are for. */
  caHint: string
  caRequired: boolean
  /** See IssuerNote. */
  needsIssuers?: boolean
}

export default function X509Fields({ value, onChange, path, submitted, caHint, caRequired, needsIssuers }: X509FieldsProps) {
  const { cas } = usePkiNames()

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <CertificateField
          value={value.certificate}
          onChange={(certificate) => onChange({ ...value, certificate })}
          submitted={submitted}
        />
        <SecretField
          label="Passphrase of its key"
          placeholder="none"
          value={value.passphrase}
          onChange={(passphrase) => onChange({ ...value, passphrase })}
          isSet={value.isSet.passphrase}
          path={[...path, 'passphrase']}
          hint="Only if the private key is protected with one."
        />
      </SimpleGrid>
      <ListField
        label="CA certificates"
        required={caRequired}
        placeholder={caRequired ? undefined : 'none'}
        suggestions={cas}
        value={value.caCertificates}
        onChange={(caCertificates) => onChange({ ...value, caCertificates })}
        error={submitted && caRequired && value.caCertificates.length === 0 && 'Choose at least one CA.'}
        hint={caHint}
      />
      {needsIssuers && (
        <IssuerNote cas={value.caCertificates}>the tunnel refuses every connection. Choose it too.</IssuerNote>
      )}
    </Stack>
  )
}
