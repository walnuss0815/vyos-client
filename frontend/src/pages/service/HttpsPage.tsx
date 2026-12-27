import { Alert, Badge, Button, Checkbox, Fieldset, Group, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import CheckField from '../../components/CheckField'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import SecretField from '../../components/SecretField'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { usePkiNames } from '../../hooks/usePkiNames'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import type { Secret } from '../../lib/configOps'
import { child } from '../../lib/configTree'
import { cidrError, listenAddressError, newNameError, numberError } from '../../lib/fieldChecks'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  HTTPS_GRAPHQL_AUTH_TYPES,
  HTTPS_TLS_VERSIONS,
  httpsApiKeyPath,
  httpsApiKeyToOps,
  httpsPath,
  httpsToOps,
  parseHttpsApiKeys,
  type HttpsApiKey,
  type HttpsConfig,
  type HttpsValues,
} from '../../lib/serviceHttpsForm'
import { compareStrings } from '../../lib/sortable'
import { queueChanges } from '../../store/pendingChanges'

const NAME = 'HTTPS API'
const KEY_WARNING =
  'If this app uses this key, it loses access to the router with the commit. Then only the command line of the router can bring it back. Make sure that the app is set up with another key.'

const columns: Column<HttpsApiKey>[] = [
  { label: 'Name', render: (key) => key.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
]

export default function HttpsPage() {
  const { https, rows, loaded, isError } = useServiceConfig()
  const keys = rows(
    (service) => parseHttpsApiKeys(child(service, 'https')),
    (key) => httpsApiKeyPath(key.name),
  )
  const [form, setForm] = useState<{ apiKey?: Queued<HttpsApiKey> }>()

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <ServiceSwitch
        name={NAME}
        path={httpsPath()}
        service={https}
        warning="This app reaches the router through this API and stops working without it. You can then only switch it on again on the command line of the router."
      >
        <Alert color="red" py="xs">
          This app reaches the router through this API. A wrong address, port, VRF, client list or key cuts it off. Use
          Safe apply for the commit, so that the router goes back on its own if you lose access.
        </Alert>
        <Section
          title="API keys"
          help="Whoever has a key can change everything on the router, like an administrator."
          action={<Button onClick={() => setForm({})}>Add key</Button>}
        >
          <DataTable
            rows={keys}
            rowKey={(key) => key.name}
            columns={columns}
            badges={(key) => !key.hasKey && <Badge color="red">No key set</Badge>}
            actions={(key) => {
              const target = `API key ${key.name}`
              return (
                <>
                  {key.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setForm({ apiKey: key })} />
                  )}
                  <DeleteAction row={key} path={httpsApiKeyPath(key.name)} target={target} warning={KEY_WARNING} />
                </>
              )
            }}
            empty="No API keys yet."
          />
        </Section>
        <Section title="Settings">
          <HttpsSettings config={https} />
        </Section>
      </ServiceSwitch>
      {form && <KeyForm apiKey={form.apiKey} keys={keys} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}

interface KeyFormProps {
  /** undefined = adding a new key. */
  apiKey?: Queued<HttpsApiKey>
  keys: Queued<HttpsApiKey>[]
  onClose: () => void
}

function KeyForm({ apiKey, keys, onClose }: KeyFormProps) {
  const [nameInput, setNameInput] = useState(apiKey?.name ?? '')
  const [value, setValue] = useState<Secret>()

  const name = nameInput.trim()
  const isSet = apiKey?.hasKey ?? false

  return (
    <FormDrawer
      title={apiKey ? `Edit API key ${name}` : 'Add API key'}
      dirty={!!value || (!apiKey && name !== '')}
      onSubmit={() =>
        queueChanges(httpsApiKeyToOps(name, value), { kind: apiKey ? 'changed' : 'new', text: `API key ${name}` })
      }
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {isSet && apiKey?.queued !== 'new' && (
            <Alert color="red" py="xs">
              {KEY_WARNING}
            </Alert>
          )}
          <TextField
            label="Name"
            required={!apiKey}
            disabled={!!apiKey}
            data-autofocus={apiKey ? undefined : true}
            placeholder="monitoring"
            value={nameInput}
            onChange={setNameInput}
            error={
              !apiKey &&
              (submitted || name) &&
              (newNameError(name, keys) ?? (/\s/.test(name) && "Can't contain spaces."))
            }
            hint="Only to tell the keys apart. Programs don't need it."
          />
          <SecretField
            label="Key"
            required
            data-autofocus={apiKey ? true : undefined}
            value={value}
            onChange={setValue}
            isSet={isSet}
            path={[...httpsApiKeyPath(name), 'key']}
            error={
              value?.includes("'")
                ? "Can't contain a single quote (')."
                : submitted && !isSet && !value?.trim() && 'Enter a key.'
            }
            hint="Use a long random text. Keep a copy: it can't be shown here later."
          />
        </Stack>
      )}
    </FormDrawer>
  )
}

function HttpsSettings({ config }: { config: QueuedNode<HttpsConfig> }) {
  const { certificates, cas, dhParams } = usePkiNames()

  return (
    <SettingsForm<HttpsValues> target={NAME} long saved={config} committed={config.committed} toOps={httpsToOps}>
      {({ values, update }) => {
        const field = <K extends keyof HttpsValues>(key: K) => ({
          value: values[key],
          onChange: (value: HttpsValues[K]) => update(key, value),
        })
        return (
          <Stack gap="sm">
            <Fieldset legend="Reachable at">
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Port"
                    inputMode="numeric"
                    placeholder="443"
                    {...field('port')}
                    error={numberError(values.port, 1, 65535)}
                  />
                  <VrfField {...field('vrf')} />
                  <ListField
                    label="Listen addresses"
                    placeholder="all"
                    {...field('listenAddresses')}
                    check={listenAddressError}
                    hint="Addresses of the router. If you enter any, the one that this app uses has to be there."
                  />
                  <ListField
                    label="Allowed clients"
                    placeholder="everyone"
                    {...field('allowClientAddresses')}
                    check={cidrError}
                    hint="Addresses and networks. If you enter any, the address of this app has to be there."
                  />
                </SimpleGrid>
                <CheckField
                  label="Redirect HTTP to HTTPS"
                  {...field('enableHttpRedirect')}
                  hint="Also opens port 80, which only sends browsers on to HTTPS."
                />
              </Stack>
            </Fieldset>
            <Fieldset legend="Encryption">
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                  <SuggestField
                    label="Certificate"
                    placeholder="self-signed"
                    suggestions={certificates}
                    {...field('certificate')}
                    hint="From the PKI. This app must trust it, unless it is set up to accept any certificate."
                  />
                  <SuggestField
                    label="CA certificate"
                    placeholder="none"
                    suggestions={cas}
                    {...field('caCertificate')}
                    hint="From the PKI. Only used together with a certificate."
                  />
                  <SuggestField
                    label="DH parameters"
                    placeholder="none"
                    suggestions={dhParams}
                    {...field('dhParams')}
                    hint="From the PKI, with at least 2048 bits. Only some connections with TLS 1.2 use them."
                  />
                </SimpleGrid>
                <Checkbox.Group
                  size="xs"
                  label="TLS versions"
                  description="Without a choice, both are allowed."
                  value={values.tlsVersions}
                  onChange={(value) => update('tlsVersions', value)}
                >
                  <Group mt="xs">
                    {HTTPS_TLS_VERSIONS.map((version) => (
                      <Checkbox key={version} value={version} label={`TLS ${version}`} />
                    ))}
                  </Group>
                </Checkbox.Group>
              </Stack>
            </Fieldset>
            <Fieldset legend="Requests">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Largest request (MB)"
                  inputMode="numeric"
                  placeholder="1"
                  {...field('requestBodySizeLimit')}
                  error={numberError(values.requestBodySizeLimit, 1, 256)}
                />
              </SimpleGrid>
              <Stack gap="xs" mt="xs">
                <CheckField
                  label="Check paths strictly"
                  {...field('restStrict')}
                  hint="Requests with a path that VyOS doesn't know fail instead of being ignored."
                />
              </Stack>
            </Fieldset>
            <Fieldset legend="GraphQL">
              <Stack gap="xs">
                <CheckField
                  label="Offer the GraphQL API"
                  {...field('graphql')}
                  hint="A second API for other programs. This app doesn't need it."
                />
                {values.graphql && (
                  <>
                    <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
                      <SelectField
                        label="Login with"
                        options={HTTPS_GRAPHQL_AUTH_TYPES}
                        empty="Default (key)"
                        {...field('graphqlAuthType')}
                        hint="key uses the API keys above. With token, users of the router log in and get a token for a while."
                      />
                      <TextField
                        label="Token valid for (seconds)"
                        inputMode="numeric"
                        placeholder="3600"
                        {...field('graphqlExpiration')}
                        error={numberError(values.graphqlExpiration, 60, 31536000)}
                      />
                      <TextField
                        label="Secret length (bytes)"
                        inputMode="numeric"
                        placeholder="32"
                        {...field('graphqlSecretLength')}
                        error={numberError(values.graphqlSecretLength, 16, 65535)}
                        hint="Of the secret that the router signs tokens with."
                      />
                    </SimpleGrid>
                    <ListField
                      label="Allowed origins (CORS)"
                      placeholder="none"
                      {...field('graphqlCorsAllowOrigins')}
                      hint="Websites like https://example.com whose scripts may use the API in a browser."
                    />
                    <CheckField
                      label="Schema introspection"
                      {...field('graphqlIntrospection')}
                      hint="Lets programs ask which queries there are."
                    />
                  </>
                )}
              </Stack>
            </Fieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
