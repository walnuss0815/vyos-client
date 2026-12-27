import { SimpleGrid } from '@mantine/core'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { parsePKIConfig, pkiX509DefaultsPath } from '../../lib/pkiParse'
import { x509DefaultsFormToOps, x509DefaultsToFormValues } from '../../lib/pkiX509DefaultsForm'

export default function DefaultsPage() {
  const { node, loaded, isError } = useQueuedConfig('pki')
  const defaults = node((pki) => parsePKIConfig(pki).x509Defaults, pkiX509DefaultsPath())

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load PKI configuration.">
      <Section
        title="Owner of new certificates"
        help='The suggested answers when you create a certificate with "generate pki" on the command line of VyOS. They change nothing else.'
      >
        <SettingsForm
          target="certificate defaults"
          saved={x509DefaultsToFormValues(defaults)}
          committed={x509DefaultsToFormValues(defaults.committed)}
          toOps={x509DefaultsFormToOps}
        >
          {({ values, update }) => (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Country"
                placeholder="GB"
                value={values.country}
                onChange={(value) => update('country', value)}
                error={
                  values.country.trim() &&
                  !/^[A-Za-z]{2}$/.test(values.country.trim()) &&
                  'Enter the two letters of a country, like DE.'
                }
              />
              <TextField
                label="State"
                placeholder="Some-State"
                value={values.state}
                onChange={(value) => update('state', value)}
              />
              <TextField
                label="City"
                placeholder="Some-City"
                value={values.locality}
                onChange={(value) => update('locality', value)}
              />
              <TextField
                label="Organization"
                placeholder="VyOS"
                value={values.organization}
                onChange={(value) => update('organization', value)}
              />
            </SimpleGrid>
          )}
        </SettingsForm>
      </Section>
    </LoadState>
  )
}
