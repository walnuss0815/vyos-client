import { SimpleGrid } from '@mantine/core'
import { usePkiNames } from '../../hooks/usePkiNames'
import { eapolCertificateError, isEapolEmpty, type EapolValues } from '../../lib/eapol'
import { missingError } from '../../lib/formFields'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'

interface EapolFieldsProps {
  /** The config path of the interface. */
  path: string[]
  eapol: EapolValues
  onChange: (eapol: EapolValues) => void
}

/** How a port or bond signs in to the network it is connected to. */
export default function EapolFields({ path, eapol, onChange }: EapolFieldsProps) {
  const { certificates, protectedCertificates, cas } = usePkiNames()
  const { certificate, passphrase, isSet } = eapol
  return (
    <OptionalFieldset legend="Sign-in with a certificate (802.1X)" empty={isEapolEmpty(eapol)}>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Certificate"
          options={certificates.filter((name) => !protectedCertificates.includes(name))}
          empty="No sign-in"
          value={certificate}
          onChange={(certificate) => onChange({ ...eapol, certificate })}
          error={
            protectedCertificates.includes(certificate)
              ? 'VyOS needs one whose private key has no passphrase.'
              : eapolCertificateError(eapol)
          }
          hint="Shows the switch or provider at the other end who this router is. Only if they ask for it: some company networks and fiber connections do. Add it under PKI, with its private key."
        />
        <ListField
          label="CA certificates"
          suggestions={cas}
          value={eapol.cas}
          onChange={(cas) => onChange({ ...eapol, cas })}
          check={(ca) => (cas.length > 0 ? missingError(ca, cas, 'CA') : undefined)}
          hint="Of the other end. Without one, the router doesn't check who it signs in to."
        />
        {(isSet.passphrase || passphrase) && (
          <SecretField
            label="Passphrase of the private key"
            value={passphrase}
            onChange={(passphrase) => onChange({ ...eapol, passphrase })}
            isSet={isSet.passphrase}
            path={[...path, 'eapol', 'passphrase']}
            hint="VyOS stores it, but does nothing with it. You can remove it."
          />
        )}
      </SimpleGrid>
    </OptionalFieldset>
  )
}
