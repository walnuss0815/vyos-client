import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { usePkiNames } from '../../hooks/usePkiNames'
import { descriptionError, listenAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, missingError, type FormState } from '../../lib/formFields'
import {
  isWrongMode,
  mimeTypeError,
  newHaproxyListener,
  type HaproxyBackend,
  type HaproxyService,
} from '../../lib/loadBalancingHaproxyForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'
import { HeadersField, LogsField, RulesField } from './HaproxyListFields'

interface HaproxyServiceFieldsProps extends FormState<HaproxyService> {
  /** Those that will exist after the commit. */
  backends: HaproxyBackend[]
}

/** What is wrong with the choice of a backend. HAProxy doesn't start then,
 * although VyOS accepts it. */
function backendError(name: string, { values, backends }: HaproxyServiceFieldsProps) {
  const backend = backends.find((other) => other.name === name)
  if (!backend) return missingError(name, [], 'backend')
  if (isWrongMode(values, backend)) return "It is in tcp mode, which a service in http mode can't use."
}

/** What a service needs, and what most people set at once. */
export function HaproxyServiceMainFields(props: HaproxyServiceFieldsProps) {
  const { values, submitted, backends } = props
  const { certificates } = usePkiNames()
  const field = fieldOf(props)

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
        <SelectField
          label="Mode"
          options={['http', 'tcp']}
          empty="Default (http)"
          {...field('mode')}
          hint="http understands requests, so that rules can look at them. tcp only passes connections on."
        />
        <TextField
          label="Port"
          required
          inputMode="numeric"
          placeholder="443"
          {...field('port')}
          error={(submitted && !values.port.trim() && 'Enter a port.') || numberError(values.port, 1, 65535)}
          hint="Has to be free on the router: this app and the API use a port too, usually 443."
        />
        <ListField
          label="Backends"
          placeholder={backends.length > 0 ? 'none' : 'no backend yet'}
          suggestions={backends.map(({ name }) => name)}
          {...field('backends')}
          check={(name) => backendError(name, props)}
          hint="Where requests go that no rule matches. With several, only the last one is used."
        />
      </SimpleGrid>
      <EntriesField
        legend="Listen addresses (default: all)"
        entryName="address"
        entries={values.listeners}
        onChange={(listeners) => props.update('listeners', listeners)}
        blank={newHaproxyListener}
      >
        {(listener, change, isNew) => (
          <Stack gap="xs">
            <EntryNameField
              label="Address"
              names={values.listeners.map(({ address }) => address)}
              value={listener.address}
              onChange={(address) => change({ address })}
              isNew={isNew}
              submitted={submitted}
              placeholder="192.0.2.1"
              check={listenAddressError}
              hint="An address of this router."
            />
            <CheckField
              label="Accept the PROXY protocol"
              value={listener.acceptProxy}
              onChange={(acceptProxy) => change({ acceptProxy })}
              hint="For connections from another load balancer that tells the address of the client this way."
            />
          </Stack>
        )}
      </EntriesField>
      <Fieldset legend="Encryption">
        <Stack gap="xs">
          <ListField
            label="Certificates"
            placeholder="none, not encrypted"
            suggestions={certificates}
            {...field('certificates')}
            hint="From PKI. Only certificates with their private key are listed. With one, the service uses HTTPS."
          />
          <CheckField
            label="Redirect HTTP to HTTPS"
            {...field('redirectToHttps')}
            hint="Also opens port 80 and sends browsers from there to HTTPS."
          />
        </Stack>
      </Fieldset>
    </>
  )
}

/** Everything else. */
export function HaproxyServiceMoreFields(props: HaproxyServiceFieldsProps) {
  const { values, submitted, backends } = props
  const field = fieldOf(props)
  const usesTcp = values.mode === 'tcp'
  const usesCompression = !!values.compression || values.compressedTypes.length > 0

  return (
    <>
      <RulesField
        kind="backend"
        targets={backends.map(({ name }) => name)}
        checkTarget={(name) => backendError(name, props)}
        {...field('rules')}
        submitted={submitted}
      />
      <HeadersField {...field('headers')} submitted={submitted} usesTcp={usesTcp} />
      <OptionalFieldset legend="Compression" empty={!usesCompression}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SelectField
            label="Algorithm"
            options={['gzip', 'deflate', 'raw-deflate', 'identity']}
            empty="No compression"
            {...field('compression')}
            error={
              (usesTcp && usesCompression && 'Only possible in http mode.') ||
              (submitted && !values.compression && usesCompression && 'Choose one, or remove the types.')
            }
          />
          <ListField
            label="MIME types"
            placeholder="text/html"
            suggestions={['text/html', 'text/css', 'text/plain', 'application/javascript', 'application/json']}
            {...field('compressedTypes')}
            check={mimeTypeError}
            error={submitted && values.compression && values.compressedTypes.length === 0 && 'Add at least one type.'}
          />
        </SimpleGrid>
      </OptionalFieldset>
      <OptionalFieldset legend="Timeouts" empty={!values.clientTimeout && !values.inspectDelay}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Client (seconds)"
            inputMode="numeric"
            placeholder="from the settings"
            {...field('clientTimeout')}
            error={numberError(values.clientTimeout, 1, 3600)}
            hint="How long a client can be silent before it is disconnected."
          />
          <TextField
            label="Inspection (milliseconds)"
            inputMode="numeric"
            placeholder="none"
            {...field('inspectDelay')}
            error={numberError(values.inspectDelay, 1, 65535)}
            hint="How long to wait for the first data in tcp mode, for rules that read the domain with req-ssl-sni."
          />
        </SimpleGrid>
      </OptionalFieldset>
      <LogsField {...field('logs')} submitted={submitted} />
    </>
  )
}
