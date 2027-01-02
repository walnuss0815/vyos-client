import { Alert, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import { usePkiNames } from '../../hooks/usePkiNames'
import { ipAddressError, numberError, quotesError, targetError } from '../../lib/fieldChecks'
import { fieldOf, missingError, type FormState } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import {
  blankStunnelEntry,
  keyIdError,
  keySecretError,
  listensOnSamePort,
  needsKey,
  needsTarget,
  newStunnelKey,
  STUNNEL_LOGINS,
  stunnelEntryToOps,
  stunnelNameError,
  stunnelPath,
  type StunnelEntry,
  type StunnelMode,
} from '../../lib/serviceStunnelForm'
import EntriesField from '../EntriesField'
import EntryDrawer from '../EntryDrawer'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import OpenPortNote from './OpenPortNote'

const PROTOCOLS: Record<StunnelMode, string[]> = {
  server: ['smtp', 'imap', 'pop3', 'pgsql', 'cifs', 'proxy', 'socks'],
  client: ['smtp', 'imap', 'pop3', 'nntp', 'pgsql', 'cifs', 'connect', 'proxy', 'socks'],
}

const PROTOCOL_LABELS = {
  smtp: 'smtp: sending mail',
  imap: 'imap: reading mail',
  pop3: 'pop3: fetching mail',
  nntp: 'nntp: newsgroups',
  pgsql: 'pgsql: PostgreSQL',
  cifs: 'cifs: Windows file sharing',
  connect: 'connect: through a web proxy',
  proxy: 'proxy: also pass on the address of the device',
}

const SOCKS_LABELS: Record<StunnelMode, string> = {
  server: 'socks: any target',
  client: 'socks: for redirected connections',
}

const PROTOCOL_HINTS: Record<string, string> = {
  proxy: 'Sends the address of the device first, in the PROXY format of HAProxy. The other side has to expect that.',
  connect: 'Asks a web proxy to open the connection, for networks that only allow that way out.',
  socks:
    'The server connects to whatever each connection asks for. A client only needs this for connections that a NAT rule sends to it. For programs that use SOCKS themselves, choose no protocol there.',
}

interface StunnelDrawerProps {
  mode: StunnelMode
  entry?: StunnelEntry
  rows: Queued<StunnelEntry>[]
  /** Those of the other mode, which can use the same port. */
  others: Queued<StunnelEntry>[]
  onClose: () => void
}

export default function StunnelDrawer({ mode, entry, rows, others, onClose }: StunnelDrawerProps) {
  return (
    <EntryDrawer<StunnelEntry>
      noun={mode}
      area="Stunnel"
      entry={entry}
      blank={blankStunnelEntry()}
      rows={rows}
      toOps={(before, after) => stunnelEntryToOps(mode, before, after)}
      namePlaceholder={mode === 'server' ? 'web' : 'mail'}
      checkName={stunnelNameError}
      onClose={onClose}
    >
      {(form) => (
        <>
          <ConnectionFields
            {...form}
            mode={mode}
            taken={[...rows.filter(({ name }) => name !== form.values.name.trim()), ...others]}
          />
          {mode === 'client' && STUNNEL_LOGINS[form.values.protocol] && <ProtocolFields {...form} />}
          <SecurityFields {...form} mode={mode} />
        </>
      )}
    </EntryDrawer>
  )
}

type Fields = FormState<StunnelEntry>

function ConnectionFields({
  values,
  update,
  submitted,
  mode,
  taken,
}: Fields & { mode: StunnelMode; taken: Queued<StunnelEntry>[] }) {
  const ownAddresses = useOwnAddresses()
  const field = fieldOf({ values, update })
  const { listenAddress, listenPort, connectAddress, connectPort, protocol } = values
  const isServer = mode === 'server'
  const clash = listenPort.trim() ? listensOnSamePort(values, taken) : undefined

  return (
    <>
      <Fieldset legend={isServer ? 'Accept encrypted connections on' : 'Accept connections without TLS on'}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="Listen address"
            placeholder="all"
            suggestions={['127.0.0.1', ...ownAddresses]}
            {...field('listenAddress')}
            error={ipAddressError(listenAddress)}
            hint="An address of the router. With 127.0.0.1, only programs on the router itself can connect."
          />
          <TextField
            label="Listen port"
            required
            inputMode="numeric"
            placeholder={isServer ? '8443' : '2525'}
            {...field('listenPort')}
            error={
              numberError(listenPort, 1, 65535) ??
              (clash ? `Already used by ${clash.name}.` : submitted && !listenPort.trim() && 'Enter a port.')
            }
          />
        </SimpleGrid>
      </Fieldset>
      {needsTarget(mode, values) && (
        <Fieldset legend={isServer ? 'Pass them on without TLS to' : 'Pass them on encrypted to'}>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Target address"
              placeholder="this router"
              {...field('connectAddress')}
              error={targetError(connectAddress)}
            />
            <TextField
              label="Target port"
              required
              inputMode="numeric"
              placeholder={isServer ? '80' : '465'}
              {...field('connectPort')}
              error={numberError(connectPort, 1, 65535) ?? (submitted && !connectPort.trim() && 'Enter a port.')}
            />
          </SimpleGrid>
        </Fieldset>
      )}
      <SelectField
        label="Protocol"
        options={PROTOCOLS[mode]}
        labels={{ ...PROTOCOL_LABELS, socks: SOCKS_LABELS[mode] }}
        empty="Any: encrypted from the start"
        {...field('protocol')}
        hint={
          PROTOCOL_HINTS[protocol] ??
          'Only for programs that start without encryption and switch to it (STARTTLS), such as mail on port 587. Most need nothing here.'
        }
      />
      {!isServer && !listenAddress.trim() && (
        <OpenPortNote everywhere>Everyone who reaches the port gets to the target through this router.</OpenPortNote>
      )}
      {isServer && protocol === 'socks' && !needsKey(values) && (
        <Alert color="red" py="xs">
          Everyone who reaches the port can get to whatever the router reaches, also to the router itself. Add a key and
          leave out the certificate.
        </Alert>
      )}
    </>
  )
}

/** What the web proxy or the mail server asks for. */
function ProtocolFields({ values, update, submitted }: Fields) {
  const field = fieldOf({ values, update })
  const { protocol, authentication, hostAddress, hostPort, domain, isSet, name } = values
  const isConnect = protocol === 'connect'
  const options = (leaf: string) => stunnelPath('client', name.trim(), 'options', leaf)
  return (
    <Fieldset legend={isConnect ? 'Web proxy' : 'Mail server'}>
      <Stack gap="xs">
        {isConnect && (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Final address"
              required
              placeholder="vpn.example.com"
              {...field('hostAddress')}
              error={targetError(hostAddress) ?? (submitted && !hostAddress.trim() && 'Enter an address.')}
              hint="What the web proxy connects to. The target above is the web proxy."
            />
            <TextField
              label="Final port"
              required
              inputMode="numeric"
              placeholder="443"
              {...field('hostPort')}
              error={numberError(hostPort, 1, 65535) ?? (submitted && !hostPort.trim() && 'Enter a port.')}
            />
          </SimpleGrid>
        )}
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SecretField
            label="User name"
            readable
            placeholder="none"
            {...field('username')}
            isSet={isSet.username}
            path={options('username')}
            error={quotesError(values.username ?? '')}
            hint="Only used together with a password."
          />
          <SecretField
            label="Password"
            placeholder="none"
            {...field('password')}
            isSet={isSet.password}
            path={options('password')}
            error={quotesError(values.password ?? '')}
          />
          <SelectField
            label="Login method"
            options={STUNNEL_LOGINS[protocol]}
            empty={`Default (${STUNNEL_LOGINS[protocol][0]})`}
            {...field('authentication')}
            // After a change of the protocol, the other method is dropped.
            value={STUNNEL_LOGINS[protocol].includes(authentication) ? authentication : ''}
          />
          {isConnect && (
            <TextField
              label="Windows domain"
              placeholder="none"
              {...field('domain')}
              error={targetError(domain)}
              hint="Only for the login method ntlm."
            />
          )}
        </SimpleGrid>
      </Stack>
    </Fieldset>
  )
}

function SecurityFields({ values, update, submitted, mode }: Fields & { mode: StunnelMode }) {
  const { certificates, protectedCertificates, cas } = usePkiNames()
  const field = fieldOf({ values, update })
  const { certificate, keys, name } = values
  const isServer = mode === 'server'

  return (
    <>
      <SelectField
        label="Certificate"
        options={certificates.filter((other) => !protectedCertificates.includes(other))}
        empty={isServer ? 'None: only with a key' : 'None'}
        {...field('certificate')}
        error={
          protectedCertificates.includes(certificate)
            ? 'Its private key has a passphrase, so stunnel could not start.'
            : isServer && submitted && !certificate && keys.length === 0 && 'Choose a certificate, or add a key below.'
        }
        hint={isServer ? 'From the PKI.' : 'From the PKI. Only if the server asks for one.'}
      />
      <EntriesField
        legend="Keys"
        entryName="key"
        entries={keys}
        onChange={field('keys').onChange}
        blank={newStunnelKey}
      >
        {(key, change, isNew) => (
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <EntryNameField
                names={keys.map((other) => other.name)}
                value={key.name}
                onChange={(name) => change({ name })}
                isNew={isNew}
                submitted={submitted}
                placeholder="office"
                check={stunnelNameError}
              />
              <TextField
                label="ID"
                required
                placeholder="office"
                value={key.id}
                onChange={(id) => change({ id })}
                error={keyIdError(key.id) ?? (submitted && !key.id.trim() && 'Enter an ID.')}
                hint="The same on both sides."
              />
            </SimpleGrid>
            <SecretField
              label="Key"
              required
              value={key.secret}
              onChange={(secret) => change({ secret })}
              isSet={key.isSet.secret}
              path={stunnelPath(mode, name.trim(), 'psk', key.name.trim(), 'secret')}
              error={
                keySecretError(key.secret) ?? (submitted && !key.isSet.secret && !key.secret?.trim() && 'Enter the key.')
              }
              hint="The same on both sides, for example from openssl rand -hex 32."
            />
          </Stack>
        )}
      </EntriesField>
      {isServer && keys.length > 0 && certificate && (
        <Alert color="yellow" py="xs">
          With a certificate, the server also lets in everyone without a key. Leave it out if only those with a key may
          connect.
        </Alert>
      )}
      {!isServer && keys.length > 0 && (
        <Text size="xs" c="dimmed">
          The key proves to the server who this client is. It doesn&apos;t prove that the server is the right one: the
          client also accepts servers that only show a certificate.
        </Text>
      )}
      <OptionalFieldset legend="Options without effect" empty={values.cas.length === 0}>
        <ListField
          label="Certificate authorities"
          suggestions={cas}
          {...field('cas')}
          check={(ca) => (cas.length > 0 ? missingError(ca, cas, 'CA') : undefined)}
          hint="From the PKI. VyOS passes them on to stunnel, but doesn't have it check anything with them."
        />
      </OptionalFieldset>
    </>
  )
}
