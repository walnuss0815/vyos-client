import { Alert, Checkbox, Fieldset, Input, SimpleGrid, Stack, Text } from '@mantine/core'
import { useIsSince } from '../../hooks/useIsSince'
import { usePkiNames } from '../../hooks/usePkiNames'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { listenAddressError, numberError, prefixError, quotesError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  addressWithoutLoginError,
  addressWithoutPortError,
  blankInput,
  blankTarget,
  durationError,
  hasSecretAfter,
  hasTarget,
  influxOrganizationError,
  influxTokenError,
  labelError,
  secretPath,
  TARGET_KINDS,
  TELEGRAF_SOURCES,
  telegrafInputPath,
  telegrafPath,
  telegrafToOps,
  webAddressError,
  wordError,
  type TargetKind,
  type TelegrafTargets,
  type TelegrafValues,
} from '../../lib/serviceTelegrafForm'
import CheckField from '../CheckField'
import CheckGroupField from '../CheckGroupField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import NameValuesField from '../NameValuesField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import VrfField from '../VrfField'
import OpenPortNote from './OpenPortNote'

interface TargetFieldsProps<V> {
  values: V
  /** As they are without the edits. */
  saved?: V
  change: (values: Partial<V>) => void
  submitted: boolean
}

const TARGETS: {
  [K in TargetKind]: {
    name: string
    about: string
    Fields: (props: TargetFieldsProps<TelegrafTargets[K]>) => React.ReactNode
  }
} = {
  'prometheus-client': {
    name: 'Prometheus',
    about: 'A monitoring server that fetches the values from the router itself.',
    Fields: PrometheusFields,
  },
  influxdb: {
    name: 'InfluxDB',
    about: 'A database for values over time, often shown with Grafana. The router sends to version 2.',
    Fields: InfluxdbFields,
  },
  loki: { name: 'Loki', about: 'A server for logs that belongs to Grafana.', Fields: LokiFields },
  splunk: {
    name: 'Splunk',
    about: 'A commercial platform to search logs and values. The router sends to its HTTP Event Collector.',
    Fields: SplunkFields,
  },
  'azure-data-explorer': {
    name: 'Azure Data Explorer',
    about: 'A database for large amounts of data in the cloud of Microsoft.',
    Fields: AzureFields,
  },
}

interface TelegrafFormProps {
  name: string
  config: QueuedNode<TelegrafValues>
  onClose?: () => void
}

export default function TelegrafForm({ name, config, onClose }: TelegrafFormProps) {
  return (
    <SettingsForm<TelegrafValues>
      target={name}
      saved={config}
      committed={config.committed}
      toOps={telegrafToOps}
      onClose={onClose}
      long
    >
      {(form) => {
        const { values, update, submitted, hasField } = form
        const field = fieldOf(form)
        const { inputs, interval, collectionJitter, flushInterval, flushJitter } = values
        const noTarget = !hasTarget(values)
        return (
          <Stack gap="sm">
            <Fieldset legend="Where the values go">
              <Stack gap="xs">
                {TARGET_KINDS.map((kind, index) => (
                  <Checkbox
                    key={kind}
                    label={TARGETS[kind].name}
                    description={TARGETS[kind].about}
                    checked={values[kind] !== undefined}
                    onChange={(e) => update(kind, e.target.checked ? (config[kind] ?? blankTarget(kind)) : undefined)}
                    aria-invalid={(onClose && submitted && noTarget && index === 0) || undefined}
                  />
                ))}
                <Text size="xs" c="dimmed">
                  If one of them can&apos;t be reached, later changes of Telegraf can take VyOS more than a minute.
                </Text>
                {onClose && submitted && noTarget && <Input.Error size="xs">Choose at least one.</Input.Error>}
                {!onClose && noTarget && (
                  <Alert color="yellow" py="xs">
                    Without one of these, Telegraf doesn&apos;t run.
                  </Alert>
                )}
              </Stack>
            </Fieldset>
            {TARGET_KINDS.map((kind) => (
              <TargetFieldset
                key={kind}
                kind={kind}
                values={values[kind]}
                saved={config[kind]}
                onChange={(value) => update(kind, value)}
                submitted={submitted}
              />
            ))}
            <OptionalFieldset
              legend="Also collect from other places"
              empty={inputs.length === 0 && !values.frrMetrics}
              folded="Only values of this router"
            >
              <Stack gap="xs">
                <CheckField
                  label="Also send the values of the FRR exporter"
                  {...field('frrMetrics')}
                  hint="Needs the Prometheus FRR exporter on this page, in the same VRF."
                />
                <EntriesField
                  legend="Prometheus addresses"
                  entryName="address"
                  entries={inputs}
                  onChange={field('inputs').onChange}
                  blank={blankInput}
                  hidden={!hasField(values, 'inputs')}
                >
                  {(input, change, isNew) => {
                    const saved = config.inputs.find((other) => other.name === input.name)
                    return (
                      <Stack gap="xs">
                        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                          <EntryNameField
                            names={inputs.map((other) => other.name)}
                            value={input.name}
                            onChange={(name) => change({ name })}
                            isNew={isNew}
                            submitted={submitted}
                            placeholder="switch"
                            check={(name) => /[\s'"]/.test(name) && "Can't contain spaces or quotes."}
                          />
                          <TextField
                            label="Address"
                            required
                            placeholder="http://192.0.2.20:9100/metrics"
                            value={input.url}
                            onChange={(url) => change({ url })}
                            error={
                              addressWithoutLoginError(input.url) ??
                              (submitted && !input.url.trim() && 'Enter an address.')
                            }
                          />
                          <TextField
                            label="User name"
                            placeholder="none"
                            value={input.username}
                            onChange={(username) => change({ username })}
                            error={quotesError(input.username)}
                          />
                          <SecretField
                            label="Password"
                            placeholder="none"
                            value={input.password}
                            onChange={(password) => change({ password })}
                            isSet={saved?.isSet.password ?? false}
                            path={[...telegrafInputPath(input.name), 'password']}
                            error={quotesError(input.password ?? '')}
                          />
                        </SimpleGrid>
                        <CheckField
                          label="Don't check the certificate"
                          value={input.noVerify}
                          onChange={(noVerify) => change({ noVerify })}
                        />
                      </Stack>
                    )
                  }}
                </EntriesField>
              </Stack>
            </OptionalFieldset>
            <OptionalFieldset
              legend={hasField(values, 'interval') ? 'Times, tags and other options' : 'Other options'}
              empty={
                ![interval, collectionJitter, flushInterval, flushJitter, values.vrf].some(Boolean) &&
                !values.debug &&
                values.tags.length === 0 &&
                values.sources.length === 0
              }
            >
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Collect values every"
                    placeholder="15s"
                    {...field('interval')}
                    error={durationError(interval)}
                  />
                  <TextField
                    label="Spread collecting over"
                    placeholder="5s"
                    {...field('collectionJitter')}
                    error={durationError(collectionJitter, { zero: true })}
                    hint="Each kind of value waits for a random time up to this, so that they don't all load the router at once."
                  />
                  <TextField
                    label="Send values every"
                    placeholder="15s"
                    {...field('flushInterval')}
                    error={durationError(flushInterval)}
                  />
                  <TextField
                    label="Spread sending over"
                    placeholder="0s"
                    {...field('flushJitter')}
                    error={durationError(flushJitter, { zero: true })}
                    hint="Useful if many routers send to the same server."
                  />
                  <VrfField {...field('vrf')} />
                </SimpleGrid>
                <NameValuesField
                  legend="Tags"
                  entryName="tag"
                  {...field('tags')}
                  entries={values.tags}
                  submitted={submitted}
                  path={telegrafPath('global-tag')}
                  example={{ name: 'site', value: 'office' }}
                  checkName={(name) => wordError(name) ?? false}
                />
                <CheckGroupField
                  label="What to collect"
                  options={TELEGRAF_SOURCES}
                  {...field('sources')}
                  hint="The tested versions of VyOS save this, but always collect everything."
                />
                <CheckField
                  label="Detailed log"
                  {...field('debug')}
                  hint="To find out why values don't arrive. The messages are in the system log."
                />
              </Stack>
            </OptionalFieldset>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

interface TargetFieldsetProps<K extends TargetKind> {
  kind: K
  values?: TelegrafTargets[K]
  saved?: TelegrafTargets[K]
  onChange: (values: TelegrafTargets[K]) => void
  submitted: boolean
}

function TargetFieldset<K extends TargetKind>({ kind, values, saved, onChange, submitted }: TargetFieldsetProps<K>) {
  if (!values) return null
  const { name, Fields } = TARGETS[kind]
  return (
    <Fieldset legend={name}>
      <Fields
        values={values}
        saved={saved}
        change={(changed) => onChange({ ...values, ...changed })}
        submitted={submitted}
      />
    </Fieldset>
  )
}

/** Shows an error of an address only once it is edited: VyOS accepts more, and
 * an old value has to stay editable. */
const changedError = (value: string, saved: string | undefined, check: (value: string) => string | undefined) =>
  value === saved ? undefined : check(value)

const missing = (submitted: boolean, value: string, error: string) => submitted && !value.trim() && error

function PrometheusFields({ values, change }: TargetFieldsProps<TelegrafTargets['prometheus-client']>) {
  const hasLogin = !!values.username.trim() && hasSecretAfter(values)
  return (
    <Stack gap="xs">
      {!hasLogin && (
        <OpenPortNote everywhere={!values.listenAddress.trim()}>
          Without a user name and a password, whoever reaches the port can read the values.
        </OpenPortNote>
      )}
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Listen address"
          placeholder="all"
          value={values.listenAddress}
          onChange={(listenAddress) => change({ listenAddress })}
          error={listenAddressError(values.listenAddress)}
          hint="An address of the router."
        />
        <TextField
          label="Port"
          inputMode="numeric"
          placeholder="9273"
          value={values.port}
          onChange={(port) => change({ port })}
          error={numberError(values.port, 1, 65535)}
        />
        <TextField
          label="User name"
          placeholder="none"
          value={values.username}
          onChange={(username) => change({ username })}
          error={quotesError(values.username)}
          hint="VyOS ignores the user name without a password, and the other way round."
        />
        <SecretField
          label="Password"
          placeholder="none"
          value={values.secret}
          onChange={(secret) => change({ secret })}
          isSet={values.isSet.secret}
          path={secretPath('prometheus-client')}
          error={quotesError(values.secret ?? '')}
        />
        <ListField
          label="Allowed networks"
          placeholder="all"
          value={values.allowFrom}
          onChange={(allowFrom) => change({ allowFrom })}
          check={(value) => prefixError(value, value.includes(':'))}
        />
        <SelectField
          label="Format of the values"
          options={['1', '2']}
          empty="Default (2)"
          value={values.metricVersion}
          onChange={(metricVersion) => change({ metricVersion })}
          hint="How Telegraf names the values. Version 1 is only for dashboards that were made for it."
        />
      </SimpleGrid>
    </Stack>
  )
}

function InfluxdbFields({ values, saved, change, submitted }: TargetFieldsProps<TelegrafTargets['influxdb']>) {
  const { certificates, protectedCertificates, cas } = usePkiNames()
  const { has } = useRouterOptions()
  const hasTlsOption = (option: string) => has(telegrafPath('influxdb', 'tls', option))
  const { caCertificate, certificate, serverName, noVerify } = values
  const hasTls = noVerify || [caCertificate, certificate, serverName].some((text) => text.trim())
  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Address"
          required
          placeholder="https://influx.example.com"
          value={values.url}
          onChange={(url) => change({ url })}
          error={
            changedError(values.url, saved?.url, (url) => addressWithoutPortError(url, 'no path')) ??
            missing(submitted, values.url, 'Enter the address of the server.')
          }
          // Without the option not to check it, VyOS never does.
          hint={hasTlsOption('insecure') ? undefined : 'With https, this version of VyOS never checks the certificate of the server.'}
        />
        <TextField
          label="Port"
          inputMode="numeric"
          placeholder="8086"
          value={values.port}
          onChange={(port) => change({ port })}
          error={numberError(values.port, 1, 65535)}
          hint="Enter 443 if the server is behind a web server with https."
        />
        <TextField
          label="Organization"
          required
          placeholder="home"
          value={values.organization}
          onChange={(organization) => change({ organization })}
          error={
            influxOrganizationError(values.organization) ??
            missing(submitted, values.organization, 'Enter the organization.')
          }
        />
        <TextField
          label="Bucket"
          placeholder="main"
          value={values.bucket}
          onChange={(bucket) => change({ bucket })}
          error={quotesError(values.bucket)}
          hint="Where InfluxDB stores the values. It has to exist there."
        />
        <SecretField
          label="Token"
          required
          value={values.secret}
          onChange={(secret) => change({ secret })}
          isSet={values.isSet.secret}
          path={secretPath('influxdb')}
          error={influxTokenError(values.secret ?? '') ?? (submitted && !hasSecretAfter(values) && 'Enter the token.')}
          hint="An API token from InfluxDB that can write to the bucket."
        />
      </SimpleGrid>
      <OptionalFieldset
        legend="Encryption"
        empty={!hasTls}
        folded="With https, checked with the usual certificate authorities"
      >
        <Stack gap="xs">
          {hasTls && values.url.trim() && !/^https:/i.test(values.url.trim()) && (
            // The address is the field to correct, but it can be right on its own.
            <Input.Error size="xs" aria-invalid tabIndex={-1}>
              These options need an address with https.
            </Input.Error>
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="CA certificate"
              options={cas}
              empty="The usual ones"
              value={caCertificate}
              onChange={(caCertificate) => change({ caCertificate })}
              error={caCertificate && noVerify && "Can't be combined with the option below."}
              hint="From PKI, if the server has a certificate of your own."
              hidden={!hasTlsOption('ca-certificate')}
            />
            <SelectField
              label="Certificate of the router"
              options={certificates.filter((name) => !protectedCertificates.includes(name))}
              empty="None"
              value={certificate}
              onChange={(certificate) => change({ certificate })}
              hint="From PKI, if the server asks for one."
              hidden={!hasTlsOption('certificate')}
            />
            <TextField
              label="Name in the certificate"
              placeholder="as in the address"
              value={serverName}
              onChange={(serverName) => change({ serverName })}
              error={
                serverName.trim() &&
                !/^[A-Za-z0-9]([-.A-Za-z0-9]*[A-Za-z0-9])?$/.test(serverName.trim()) &&
                'Enter a name like influx.example.com.'
              }
              hidden={!hasTlsOption('server-name')}
            />
          </SimpleGrid>
          <CheckField
            label="Don't check the certificate"
            value={noVerify}
            onChange={(noVerify) => change({ noVerify })}
            hint="Someone on the way could then read the token."
            hidden={!hasTlsOption('insecure')}
          />
        </Stack>
      </OptionalFieldset>
    </Stack>
  )
}

function LokiFields({ values, saved, change, submitted }: TargetFieldsProps<TelegrafTargets['loki']>) {
  const hasPassword = hasSecretAfter(values)
  const takesPath = useIsSince(2026, 11)
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="Address"
        required
        placeholder="http://192.0.2.30"
        value={values.url}
        onChange={(url) => change({ url })}
        error={
          changedError(values.url, saved?.url, (url) => addressWithoutPortError(url, 'path')) ??
          missing(submitted, values.url, 'Enter the address of the server.')
        }
        hint={
          takesPath
            ? "With a path only if Loki doesn't use the usual one, /loki/api/v1/push."
            : "This version of VyOS can't use a path."
        }
      />
      <TextField
        label="Port"
        inputMode="numeric"
        placeholder="3100"
        value={values.port}
        onChange={(port) => change({ port })}
        error={numberError(values.port, 1, 65535)}
      />
      <TextField
        label="User name"
        placeholder="none"
        value={values.username}
        onChange={(username) => change({ username })}
        error={
          quotesError(values.username) ??
          (submitted && hasPassword && !values.username.trim() && 'Enter a user name, or remove the password.')
        }
      />
      <SecretField
        label="Password"
        placeholder="none"
        value={values.secret}
        onChange={(secret) => change({ secret })}
        isSet={values.isSet.secret}
        path={secretPath('loki')}
        error={
          quotesError(values.secret ?? '') ??
          (submitted && !hasPassword && !!values.username.trim() && 'Enter the password, or remove the user name.')
        }
      />
      <TextField
        label="Label with the name of the value"
        placeholder="none"
        value={values.metricNameLabel}
        onChange={(metricNameLabel) => change({ metricNameLabel })}
        error={labelError(values.metricNameLabel)}
        hint="With a label, you can filter for the name in Loki."
      />
    </SimpleGrid>
  )
}

function SplunkFields({ values, saved, change, submitted }: TargetFieldsProps<TelegrafTargets['splunk']>) {
  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Address"
          required
          placeholder="https://splunk.example.com:8088/services/collector"
          value={values.url}
          onChange={(url) => change({ url })}
          error={
            changedError(values.url, saved?.url, webAddressError) ??
            missing(submitted, values.url, 'Enter the address of the collector.')
          }
          hint="The whole address, with port and path."
        />
        <SecretField
          label="Token"
          required
          value={values.secret}
          onChange={(secret) => change({ secret })}
          isSet={values.isSet.secret}
          path={secretPath('splunk')}
          error={quotesError(values.secret ?? '') ?? (submitted && !hasSecretAfter(values) && 'Enter the token.')}
          hint="From the HTTP Event Collector in Splunk."
        />
      </SimpleGrid>
      <CheckField
        label="Don't check the certificate"
        value={values.noVerify}
        onChange={(noVerify) => change({ noVerify })}
        hint="Someone on the way could then read the token."
      />
    </Stack>
  )
}

function AzureFields({ values, saved, change, submitted }: TargetFieldsProps<TelegrafTargets['azure-data-explorer']>) {
  const word = (label: string, key: 'database' | 'clientId' | 'tenantId', error: string, hint?: string) => (
    <TextField
      label={label}
      required
      value={values[key]}
      onChange={(value) => change({ [key]: value })}
      error={wordError(values[key]) ?? missing(submitted, values[key], error)}
      hint={hint}
    />
  )
  const single = values.groupMetrics === 'single-table'
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="Address"
        required
        placeholder="https://cluster.westeurope.kusto.windows.net"
        value={values.url}
        onChange={(url) => change({ url })}
        error={
          changedError(values.url, saved?.url, webAddressError) ??
          missing(submitted, values.url, 'Enter the address of the cluster.')
        }
      />
      {word('Database', 'database', 'Enter the database.', 'It has to exist already.')}
      {word('Tenant ID', 'tenantId', 'Enter the tenant ID.')}
      {word(
        'Client ID',
        'clientId',
        'Enter the client ID.',
        'Of the application in Azure that can write to the database.',
      )}
      <SecretField
        label="Client secret"
        required
        value={values.secret}
        onChange={(secret) => change({ secret })}
        isSet={values.isSet.secret}
        path={secretPath('azure-data-explorer')}
        error={wordError(values.secret ?? '') ?? (submitted && !hasSecretAfter(values) && 'Enter the client secret.')}
        hint="VyOS doesn't accept ~ and dots, which many secrets of Azure have. Create new ones there until one has neither."
      />
      <SelectField
        label="Tables"
        options={['table-per-metric', 'single-table']}
        labels={{ 'table-per-metric': 'One for each kind of value', 'single-table': 'A single one' }}
        empty="Default (one for each kind of value)"
        value={values.groupMetrics}
        onChange={(groupMetrics) => change({ groupMetrics })}
      />
      {(single || values.table) && (
        <TextField
          label="Name of the table"
          required={single}
          value={values.table}
          onChange={(table) => change({ table })}
          error={
            wordError(values.table) ?? (single && missing(submitted, values.table, 'Enter the name of the table.'))
          }
        />
      )}
    </SimpleGrid>
  )
}
