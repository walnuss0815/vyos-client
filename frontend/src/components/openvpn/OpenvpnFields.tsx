import { Alert, Anchor, Fieldset, Radio, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useDataCiphers } from '../../hooks/useDataCiphers'
import { useIsSince } from '../../hooks/useIsSince'
import { usePKIExpiry } from '../../hooks/usePKIExpiry'
import { usePkiNames } from '../../hooks/usePkiNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { domainError, ipAddressError, numberError } from '../../lib/fieldChecks'
import { keptEntries, missingError } from '../../lib/formFields'
import { parseInterfaces } from '../../lib/interfaceParse'
import { unchosenIssuers } from '../../lib/pkiParse'
import {
  DATA_CIPHERS,
  fingerprintError,
  hasIpv6Inside,
  hostError,
  isInBridge,
  missingFields,
  networkPrefixError,
  OPENVPN_MODES,
  OPENVPN_PORT,
  openvpnErrors,
  openvpnFormat,
  openvpnPath,
  protocolsOf,
  showsOption,
  STATIC_KEY_CIPHERS,
  usesSharedSecret,
  withMode,
  withSharedSecret,
  type OpenvpnContext,
  type OpenvpnValues,
} from '../../lib/openvpnForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import type { TypeFieldsProps } from '../interfaces/InterfaceForm'
import InterfaceOptionFields from '../interfaces/InterfaceOptionFields'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import VrfField from '../VrfField'

type Props = TypeFieldsProps<OpenvpnValues>

const PROTOCOL_LABELS: Record<string, Record<string, string>> = {
  server: { udp: 'UDP', 'tcp-passive': 'TCP' },
  client: { udp: 'UDP', 'tcp-active': 'TCP' },
  'site-to-site': {
    udp: 'UDP',
    'tcp-passive': 'TCP, waits for the other side',
    'tcp-active': 'TCP, connects to the other side',
  },
}

const PKI_NEEDS: Record<string, string> = {
  server: 'A server needs its own certificate with the private key, and the CA that has signed those of the clients.',
  client:
    'A client needs the CA of the server. Most servers also want a certificate with its private key, a user name and password, or both.',
  'site-to-site':
    'Each side needs its own certificate with the private key. It knows the other one by its CA, or by the fingerprint of its certificate.',
}

const LOGIN_TITLES: Record<string, string> = {
  server: 'Who may connect',
  client: 'How this router signs in',
  'site-to-site': 'How the two sides know each other',
}

const cipherLabels = Object.fromEntries(
  DATA_CIPHERS.map((cipher) => [cipher, cipher === 'none' ? 'none (not encrypted!)' : cipher]),
)

function useOpenvpnFields({ name, values, update, submitted, hasField }: Props) {
  const { rows, node } = useQueuedConfig('interfaces')
  const { protectedCertificates } = usePkiNames()
  const { tree } = node((tree) => ({ tree }), ['interfaces'])
  const others = keptEntries(
    rows(
      (tree) => parseInterfaces(tree, 'openvpn', openvpnFormat.parse),
      (iface) => openvpnPath(iface.name),
    ),
  ).filter((iface) => iface.name !== name)
  const context: OpenvpnContext = { inBridge: isInBridge(name, tree), others, protectedCertificates }
  const errors = openvpnErrors(values, context)
  const missing = submitted ? missingFields(values, context) : {}

  return <K extends keyof OpenvpnValues>(key: K) => ({
    value: values[key],
    onChange: (value: OpenvpnValues[K]) => update({ [key]: value } as Partial<OpenvpnValues>),
    error: errors[key as keyof typeof errors] ?? missing[key as keyof typeof missing],
    hidden: !hasField(values, key),
  })
}

/** The mode of an OpenVPN interface, and what each mode needs. */
export function OpenvpnFields(props: Props) {
  const { name, isNew, values, update, hasField } = props
  const interruptsClients = !useIsSince(2026, 11)
  const [oldMode] = useState(values.mode)
  const field = useOpenvpnFields(props)
  const { mode } = values
  const modeError = field('mode').error
  const shows = (option: Parameters<typeof showsOption>[1]) => showsOption(values, option)
  const isSite = mode === 'site-to-site'
  /** Without the cipher that VyOS wants, if this version doesn't know it. */
  const change = (next: OpenvpnValues) =>
    update(hasField(values, 'fallbackCipher') ? next : { ...next, fallbackCipher: values.fallbackCipher })

  return (
    <>
      <Radio.Group
        size="xs"
        label="Mode"
        required
        value={mode}
        onChange={(mode) => change(withMode(values, mode))}
        error={modeError}
      >
        <Stack gap="xs" my={4}>
          {Object.entries(OPENVPN_MODES).map(([value, { label, use }], index) => (
            <Radio
              key={value}
              size="xs"
              value={value}
              label={label}
              description={use}
              // The first one gets the focus after a failed submit.
              aria-invalid={modeError && index === 0 ? true : undefined}
            />
          ))}
        </Stack>
      </Radio.Group>
      {!isNew && mode !== oldMode && (
        <Alert color="yellow" py="xs">
          This also removes what only the old mode has
          {oldMode === 'server' && ', such as the network for the clients and the settings of each client'}.
        </Alert>
      )}

      {!isNew && mode === 'server' && oldMode === 'server' && (
        <Text size="xs" c="dimmed">
          A change here interrupts all connected clients. They notice that after the time under Connection, by default
          after 10 minutes, and then connect again.
          {!interruptsClients && " The settings of a single client don't interrupt the others."}
        </Text>
      )}

      {mode && (
        <>
          {shows('remoteHosts') && (
            <ListField
              label={mode === 'client' ? 'Server' : 'Other side'}
              required={mode === 'client'}
              placeholder="vpn.example.com"
              {...field('remoteHosts')}
              check={hostError}
              hint={
                mode === 'client'
                  ? 'The address or name of the server. With several, the router tries one after the other.'
                  : 'The address or name where this router reaches the other one. Leave it empty if only the other side connects.'
              }
            />
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            {shows('localPort') && (
              <TextField
                label="Port"
                inputMode="numeric"
                placeholder={OPENVPN_PORT}
                {...field('localPort')}
                hint="Where the other side reaches this router."
              />
            )}
            {shows('remotePort') && (
              <TextField
                label={mode === 'client' ? 'Port of the server' : 'Port of the other side'}
                inputMode="numeric"
                placeholder={OPENVPN_PORT}
                {...field('remotePort')}
              />
            )}
            <SelectField
              label="Protocol"
              options={protocolsOf(mode)}
              labels={PROTOCOL_LABELS[mode]}
              empty="Default (UDP)"
              {...field('protocol')}
              hint="The same on both sides. UDP is faster. TCP gets through more networks that block VPNs."
            />
          </SimpleGrid>
          {shows('subnets') && (
            <ListField
              label="Network for the clients"
              required
              placeholder="10.8.0.0/24"
              {...field('subnets')}
              check={networkPrefixError}
              hint="The clients get their addresses in the tunnel from it, and this router takes the first one. Enter one that nothing else uses, and at most one for IPv4 and one for IPv6. Only a server in a bridge can do without."
            />
          )}
          {shows('localAddresses') && <TunnelEnds {...props} />}

          <Fieldset legend={LOGIN_TITLES[mode]}>
            <Stack gap="xs">
              {isSite && (
                <Radio.Group
                  size="xs"
                  aria-label="How the two sides know each other"
                  value={usesSharedSecret(values) ? 'secret' : 'certificates'}
                  onChange={(value) => change(withSharedSecret(values, value === 'secret'))}
                >
                  <Stack gap="xs" my={4}>
                    <Radio size="xs" value="certificates" label="Certificates" />
                    <Radio
                      size="xs"
                      value="secret"
                      label="A shared secret (old)"
                      description="Only for a side that knows nothing else."
                    />
                  </Stack>
                </Radio.Group>
              )}
              {isSite && usesSharedSecret(values) ? <SharedSecretFields {...props} /> : <CertificateFields {...props} />}
              {(shows('username') || shows('password')) && (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <SecretField
                    label="User name"
                    readable
                    placeholder="none"
                    {...field('username')}
                    isSet={values.isSet.username}
                    path={openvpnPath(name, 'authentication', 'username')}
                    hint="Only if the server asks for one."
                  />
                  <SecretField
                    label="Password"
                    placeholder="none"
                    {...field('password')}
                    isSet={values.isSet.password}
                    path={openvpnPath(name, 'authentication', 'password')}
                  />
                </SimpleGrid>
              )}
              {mode === 'client' && (
                <Text size="xs" c="dimmed">
                  The server can send routes to this router, up to all of its traffic. The raw option route-nopull below
                  ignores them.
                </Text>
              )}
            </Stack>
          </Fieldset>

          {shows('pushRoutes') && <ReachableFields {...props} />}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <VrfField
              value={values.vrf}
              onChange={(vrf) => update({ vrf })}
              hint="For what comes out of the tunnel. The connection to the other side always uses the default VRF."
            />
            <TextField
              label="MTU"
              inputMode="numeric"
              placeholder="1500"
              value={values.mtu}
              onChange={(mtu) => update({ mtu })}
              error={
                numberError(values.mtu, 100, 16000) ??
                (values.mtu.trim() && Number(values.mtu) < 1280 && hasIpv6Inside(values) && 'IPv6 in the tunnel needs at least 1280.')
              }
              hidden={!hasField(values, 'mtu')}
              hint="The size of the largest packet in bytes. The same on both sides. If websites don't load through the tunnel, set the MSS below."
            />
          </SimpleGrid>
        </>
      )}
    </>
  )
}

/** The addresses of a site-to-site tunnel. */
function TunnelEnds(props: Props) {
  const field = useOpenvpnFields(props)
  const isTap = props.values.deviceType === 'tap'
  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <ListField
        label="Own address in the tunnel"
        required
        placeholder="10.9.0.1"
        {...field('localAddresses')}
        check={ipAddressError}
        hint="Without a prefix length. At most one for IPv4 and one for IPv6."
      />
      <ListField
        label="Other address in the tunnel"
        required={!isTap}
        placeholder="10.9.0.2"
        {...field('remoteAddresses')}
        check={ipAddressError}
        hint="The other side enters the same two addresses the other way round. For its networks, add a static route through this interface."
      />
      {(isTap || props.values.subnetMask) && (
        <TextField
          label="Subnet mask"
          required={isTap}
          placeholder="255.255.255.0"
          {...field('subnetMask')}
          hint='Only for the device type "Ethernet (tap)", and IPv4.'
        />
      )}
    </SimpleGrid>
  )
}

function CertificateFields(props: Props) {
  const { values } = props
  const { mode } = values
  const field = useOpenvpnFields(props)
  const { certificates, cas } = usePkiNames()
  const { cas: expiry } = usePKIExpiry()
  const isSite = mode === 'site-to-site'
  const certificate = field('certificate')
  const missingCAs = unchosenIssuers(values.cas, expiry)

  return (
    <>
      <Text size="xs" c="dimmed">
        {PKI_NEEDS[mode]} Add them under{' '}
        <Anchor component={Link} to="/pki/certificates" inherit>
          PKI
        </Anchor>{' '}
        first.
      </Text>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Certificate"
          required={mode !== 'client'}
          options={certificates}
          empty={certificates.length === 0 ? 'No certificate yet' : mode === 'client' ? 'None' : 'Choose a certificate'}
          {...certificate}
          hint="Proves who this router is. Only those with their private key are listed."
        />
        <ListField
          label="CA certificates"
          required={!isSite}
          suggestions={cas}
          placeholder={isSite ? 'none' : undefined}
          {...field('cas')}
          // Without any, they can also just not be loaded.
          check={(ca) => (cas.length > 0 ? missingError(ca, cas, 'CA') : undefined)}
          hint="The other side needs a certificate from this CA. If an intermediate CA has signed it, also choose those above."
        />
        {(isSite || values.role) && (
          <SelectField
            label="Role"
            required={isSite}
            options={['active', 'passive']}
            labels={{ active: 'Active (starts)', passive: 'Passive (waits)' }}
            empty="Choose a role"
            {...field('role')}
            hint="Which side starts to agree on the keys. Choose active on one side and passive on the other."
          />
        )}
        {isSite && <FallbackCipher {...props} />}
      </SimpleGrid>
      {missingCAs.length > 0 && (
        <Alert color="yellow" py="xs">
          A chosen CA was signed by {missingCAs.join(' or ')}, which is not chosen. VyOS accepts that, but then the
          tunnel refuses every connection (&quot;unable to get issuer certificate&quot;). Choose it too.
        </Alert>
      )}
      {isSite && <Fingerprints {...props} />}
    </>
  )
}

function FallbackCipher(props: Props) {
  return (
    <SelectField
      label="Cipher"
      options={useDataCiphers()}
      labels={cipherLabels}
      empty="Not set"
      {...useOpenvpnFields(props)('fallbackCipher')}
      hint="How the traffic is encrypted, the same on both sides. VyOS needs this."
    />
  )
}

function Fingerprints(props: Props) {
  return (
    <ListField
      label="Fingerprints of the other side"
      placeholder="8B:5F:F0:…"
      {...useOpenvpnFields(props)('fingerprints')}
      check={fingerprintError}
      hint='Only accepts these certificates, also without a CA. "openssl x509 -noout -fingerprint -sha256 -in cert.pem" shows it.'
    />
  )
}

function SharedSecretFields(props: Props) {
  const field = useOpenvpnFields(props)
  const { openvpnKeys } = usePkiNames()
  return (
    <>
      <Alert color="yellow" py="xs">
        Better use certificates. With a shared secret, whoever gets hold of the key can also read all traffic that was
        recorded before (no forward secrecy). VyOS and OpenVPN will remove this kind.
      </Alert>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Shared secret"
          required
          options={openvpnKeys}
          empty={openvpnKeys.length > 0 ? 'Choose a key' : 'No OpenVPN key yet'}
          {...field('sharedSecret')}
          hint="From PKI > Key Material > OpenVPN keys. The same key on both sides."
        />
        <SelectField
          label="Cipher"
          required
          options={STATIC_KEY_CIPHERS}
          labels={cipherLabels}
          empty="Choose a cipher"
          {...field('cipher')}
          hint="How the traffic is encrypted, the same on both sides."
        />
        {props.values.fallbackCipher && <FallbackCipher {...props} />}
      </SimpleGrid>
      <Anchor component={Link} to="/pki/key-material" size="xs">
        Add a key under PKI
      </Anchor>
    </>
  )
}

/** What the clients of a server get when they connect. */
function ReachableFields(props: Props) {
  const { values, update } = props
  const field = useOpenvpnFields(props)
  const { redirectAll, redirectLocal } = values
  return (
    <Fieldset legend="What the clients get">
      <Stack gap="xs">
        <SelectField
          label="Traffic through the tunnel"
          options={['all', 'local']}
          labels={{ all: 'All traffic, also to the internet', local: 'All traffic, server in the same network' }}
          empty="Only to the networks below"
          value={!redirectAll ? '' : redirectLocal ? 'local' : 'all'}
          onChange={(choice) =>
            update({ redirectAll: !!choice, redirectLocal: choice === 'local' ? redirectLocal || 'yes' : '' })
          }
          hint="For the internet, the source NAT rules of this router have to include the network of the clients. The last choice is for clients that reach the router without another one in between."
        />
        <EntriesField
          legend="Networks that the clients reach"
          entryName="network"
          entries={values.pushRoutes}
          onChange={(pushRoutes) => update({ pushRoutes })}
          blank={() => ({ network: '', metric: '' })}
        >
          {(route, change, isAdded) => (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Network"
                required
                disabled={!isAdded}
                placeholder="192.168.1.0/24"
                value={route.network}
                onChange={(network) => change({ network })}
                error={
                  route.network.trim()
                    ? (networkPrefixError(route.network) ??
                      (values.pushRoutes.filter((other) => other.network.trim() === route.network.trim()).length > 1 &&
                        'This network is already in the list.'))
                    : props.submitted && 'Enter a network.'
                }
              />
              <TextField
                label="Metric"
                inputMode="numeric"
                placeholder="0"
                value={route.metric}
                onChange={(metric) => change({ metric })}
                error={numberError(route.metric, 0, 4294967295)}
                hint="If a client has several routes to the network, it uses the one with the lowest metric. Not for IPv6."
              />
            </SimpleGrid>
          )}
        </EntriesField>
        {values.pushRoutes.some(({ network }) => network.includes(':')) &&
          values.subnets.length > 0 &&
          values.subnets.every((subnet) => subnet.includes(':')) && (
            <Alert color="yellow" py="xs">
              VyOS only sends these networks if the clients also have an IPv4 network.
            </Alert>
          )}
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <ListField
            label="DNS servers"
            placeholder="those of the client"
            {...field('nameServers')}
            check={ipAddressError}
            hint="The clients use them while they are connected. For this router itself, DNS forwarding has to allow their network."
          />
          <TextField
            label="Domain"
            placeholder="none"
            {...field('domainName')}
            error={domainError(values.domainName)}
            hint="The clients add it to names without dots."
          />
        </SimpleGrid>
      </Stack>
    </Fieldset>
  )
}

/** The less common options of an OpenVPN interface. */
export function OpenvpnOptions(props: Props) {
  const dataCiphers = useDataCiphers()
  const { name, values, update, hasField } = props
  const field = useOpenvpnFields(props)
  const { openvpnKeys, dhParams } = usePkiNames()
  const { mode } = values
  if (!mode) return null

  const shows = (option: Parameters<typeof showsOption>[1]) => showsOption(values, option)
  const isEmpty = (...keys: (keyof OpenvpnValues)[]) =>
    keys.every((key) => (Array.isArray(values[key]) ? values[key].length === 0 : !values[key]))
  const isSite = mode === 'site-to-site'
  const hasStartKey = values.cryptKey || values.authKey

  return (
    <>
      {(shows('topology') || !isEmpty('poolStart', 'poolStop', 'ipv6PoolBase')) && (
        <OptionalFieldset
          legend="Addresses of the clients"
          empty={isEmpty('topology', 'poolStart', 'poolStop', 'poolMask', 'poolDisabled', 'ipv6PoolBase', 'ipv6PoolDisabled')}
        >
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="First address"
                placeholder="automatic"
                {...field('poolStart')}
                hint="The range for clients without a fixed address, from the network above. Leaves room for fixed ones."
              />
              <TextField label="Last address" placeholder="automatic" {...field('poolStop')} />
              <TextField
                label="Mask for the clients"
                placeholder="that of the network"
                {...field('poolMask')}
                hint="Rarely needed."
              />
              <SelectField
                label="Topology"
                options={['subnet', 'point-to-point', 'net30']}
                labels={{ net30: 'net30 (old)' }}
                empty="Default (subnet)"
                {...field('topology')}
                hint="How the clients see the network. The others are only for very old clients, and point-to-point doesn't work on Windows."
              />
            </SimpleGrid>
            <CheckField
              label="Don't use this range"
              {...field('poolDisabled')}
              hint="Keeps the two addresses, but OpenVPN uses the whole network."
            />
            <TextField
              label="Start of the IPv6 range"
              placeholder="automatic"
              {...field('ipv6PoolBase')}
              error={values.ipv6PoolBase.trim() && !values.ipv6PoolBase.includes(':') && 'Enter an IPv6 address or prefix.'}
              hint={UNUSED}
            />
            <CheckField label="Don't use the IPv6 range" {...field('ipv6PoolDisabled')} hint={UNUSED} />
          </Stack>
        </OptionalFieldset>
      )}

      {(shows('maxClients') || values.totp) && (
        <OptionalFieldset
          legend="Limits and one-time codes"
          empty={isEmpty('maxClients', 'onlyConfigured', 'totp')}
        >
          <Stack gap="xs">
            <TextField
              label="Clients at the same time"
              inputMode="numeric"
              placeholder="1024"
              {...field('maxClients')}
              hint="At most 4096."
            />
            <CheckField
              label="Only clients with settings of their own"
              {...field('onlyConfigured')}
              hint="Rejects everyone who isn't in the table of clients, even with a valid certificate."
            />
            <CheckField
              label="Ask for a one-time code"
              value={values.totp}
              onChange={(totp) =>
                update({ totp, ...(!totp && { totpChallenge: '', totpDigits: '', totpStep: '', totpDrift: '', totpSlop: '' }) })
              }
              hint="A second factor besides the certificate, from an app such as Aegis or Google Authenticator."
            />
            {values.totp && (
              <>
                <Alert color="blue" py="xs">
                  <Text size="xs">
                    Every client needs an entry in the table of clients. VyOS then creates its secret at the commit, and
                    only shows it on the command line of the router:
                  </Text>
                  <Text size="xs" ff="monospace" mt={4} style={{ overflowWrap: 'anywhere' }}>
                    show interfaces openvpn {name || 'vtun0'} user NAME mfa qrcode
                  </Text>
                </Alert>
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <SelectField
                    label="How the client asks for it"
                    options={['enable', 'disable']}
                    labels={{ enable: 'In a field of its own', disable: 'As the password' }}
                    empty="Default (in a field of its own)"
                    {...field('totpChallenge')}
                    hint="The first one needs static-challenge in the configuration of the client."
                  />
                  <TextField label="Digits" inputMode="numeric" placeholder="6" {...field('totpDigits')} />
                  <TextField
                    label="New code every (seconds)"
                    inputMode="numeric"
                    placeholder="30"
                    {...field('totpStep')}
                    hint="Most apps only know 6 digits and 30 seconds."
                  />
                  <TextField
                    label="Clocks may differ by (seconds)"
                    inputMode="numeric"
                    placeholder="180"
                    {...field('totpSlop')}
                  />
                  <TextField
                    label="Shift of the clock (seconds)"
                    inputMode="numeric"
                    placeholder="0"
                    {...field('totpDrift')}
                    hint="Rarely needed."
                  />
                </SimpleGrid>
              </>
            )}
          </Stack>
        </OptionalFieldset>
      )}

      {!(isSite && usesSharedSecret(values)) && (
        <OptionalFieldset
          legend="More security"
          empty={
            isEmpty('cryptKey', 'authKey', 'tlsMinVersion', 'dhParams') && (isSite || isEmpty('fingerprints'))
          }
        >
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="tls-crypt key"
                options={openvpnKeys}
                empty={openvpnKeys.length > 0 ? 'None' : 'No OpenVPN key yet'}
                {...field('cryptKey')}
                hint="Recommended. Hides the start of the connection: without the key, others can't even see that OpenVPN runs here. From PKI > Key Material > OpenVPN keys."
              />
              <SelectField
                label="tls-auth key"
                options={openvpnKeys}
                empty={openvpnKeys.length > 0 ? 'None' : 'No OpenVPN key yet'}
                {...field('authKey')}
                hint="The older kind, which protects the start but doesn't hide it. Only for other sides that don't know tls-crypt."
              />
              <SelectField
                label="Oldest TLS version"
                options={['1.3', '1.2', '1.1', '1.0']}
                empty="Default (1.2)"
                {...field('tlsMinVersion')}
              />
              {shows('dhParams') && (
                <SelectField
                  label="Diffie-Hellman parameters"
                  options={dhParams}
                  empty="None (recommended)"
                  {...field('dhParams')}
                  hint="Only for very old other sides. All others agree on keys with elliptic curves. VyOS needs at least 2048 bits."
                />
              )}
            </SimpleGrid>
            {hasStartKey && (
              <Text size="xs" c="dimmed">
                Nobody can connect without the same key anymore, so all other sides need it first.
              </Text>
            )}
            {!isSite && <Fingerprints {...props} />}
          </Stack>
        </OptionalFieldset>
      )}

      <OptionalFieldset legend="Ciphers" empty={isEmpty('dataCiphers', 'hash')}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          {shows('dataCiphers') && (
            <ListField
              label="Allowed ciphers"
              placeholder="automatic"
              suggestions={dataCiphers}
              {...field('dataCiphers')}
              check={(cipher) => (DATA_CIPHERS.includes(cipher) ? undefined : 'Choose one from the list.')}
              hint="Both sides agree on the first one that they know. The default is the best choice for all current clients. none doesn't encrypt anything."
            />
          )}
          <SelectField
            label="Hash"
            options={['sha512', 'sha384', 'sha256', 'sha1', 'md5']}
            empty="Default (sha1)"
            {...field('hash')}
            hint="The same on both sides. Protects against changes on the way with tls-auth and with ciphers without gcm or poly1305, which have that built in."
          />
        </SimpleGrid>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Connection"
        empty={isEmpty(
          'localHost',
          'ipVersion',
          'keepaliveInterval',
          'keepaliveFailures',
          'persistent',
          'offload',
          'compression',
        )}
      >
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            {shows('localHost') && (
              <TextField
                label="Local address"
                placeholder="all"
                {...field('localHost')}
                hint="Only accepts connections to this address of the router."
              />
            )}
            <SelectField
              label="IP version"
              options={['ipv4', 'ipv6', ...(mode === 'server' ? ['dual-stack'] : [])]}
              labels={{ ipv4: 'Only IPv4', ipv6: 'Only IPv6', 'dual-stack': 'IPv4 and IPv6' }}
              empty="Automatic"
              {...field('ipVersion')}
              hint="Outside of the tunnel."
            />
            <TextField
              label="Keepalive (seconds)"
              inputMode="numeric"
              placeholder="10"
              {...field('keepaliveInterval')}
              hint="How often both sides say that they are still there. 0 switches it off."
            />
            <TextField
              label="Lost after missing"
              inputMode="numeric"
              placeholder="60"
              {...field('keepaliveFailures')}
              hint="So many keepalives in a row. By default, a lost connection is only noticed after 10 minutes: with 6, it is one minute."
            />
          </SimpleGrid>
          <CheckField
            label="Persistent interface"
            {...field('persistent')}
            hint="Keeps the interface and its routes when the connection is lost, so that nothing leaves around the tunnel in the meantime. VyOS then can't tell whether it is connected."
          />
          <CheckField
            label="Offload to the kernel (DCO)"
            {...field('offload')}
            hint={`Much faster. Only with the ciphers ${dataCiphers.includes('chacha20poly1305') ? 'gcm and chacha20poly1305' : 'gcm'}, and without compression.`}
          />
          <CheckField
            label="Compress (LZO)"
            {...field('compression')}
            hint="Not recommended: it can give away what is in the tunnel, and new versions of OpenVPN no longer compress. Only for an old other side that insists on it."
          />
        </Stack>
      </OptionalFieldset>

      <OptionalFieldset
        legend="Bridge"
        empty={isEmpty('deviceType', ...BRIDGE_ADDRESSES)}
      >
        <Stack gap="xs">
          <SelectField
            label="Device type"
            options={['tun', 'tap']}
            labels={{ tun: 'IP (tun)', tap: 'Ethernet (tap)' }}
            empty="Default (IP, tun)"
            {...field('deviceType')}
            hint="Ethernet carries everything, as if with a cable, so that the tunnel can be a member of a bridge. Phones can't use it. The same on both sides."
          />
          {values.deviceType === 'tap' && (
            <Text size="xs" c="dimmed">
              Then add {name || 'this interface'} to a{' '}
              <Anchor component={Link} to="/interfaces/bridge" inherit>
                bridge
              </Anchor>{' '}
              as a member.
            </Text>
          )}
          {((shows('bridgeStart') && values.deviceType === 'tap') || !isEmpty(...BRIDGE_ADDRESSES)) && (
            <>
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="First address for clients"
                  placeholder="none"
                  {...field('bridgeStart')}
                  hint="The clients get an address from the network of the bridge. Leave these four empty if its DHCP server does that."
                />
                <TextField label="Last address for clients" placeholder="none" {...field('bridgeStop')} />
                <TextField label="Mask of the bridge" placeholder="255.255.255.0" {...field('bridgeMask')} />
                <TextField
                  label="Gateway in the bridge"
                  placeholder="192.168.1.1"
                  {...field('bridgeGateway')}
                  hint="Usually the address of this router in the bridge."
                />
              </SimpleGrid>
              <CheckField
                label="Don't use these addresses"
                {...field('bridgeDisabled')}
                hint="Keeps them in the configuration."
              />
            </>
          )}
        </Stack>
      </OptionalFieldset>

      <InterfaceOptionFields
        name={name}
        values={values}
        update={update}
        hasField={hasField}
        without={['noLinkDetect', ...(values.deviceType === 'tap' ? [] : NEEDS_MAC.filter((key) => isEmpty(key)))]}
      />

      <OptionalFieldset legend="Raw OpenVPN options" empty={isEmpty('rawOptions')}>
        <Stack gap="xs">
          <Alert color="yellow" py="xs">
            VyOS doesn't check these. A wrong option keeps the tunnel from starting without an error at the commit, and
            some run programs on the router with the rights of OpenVPN. Only enter what you understand.
          </Alert>
          <ListField
            label="Options"
            commas
            placeholder="none"
            {...field('rawOptions')}
            hint={`One per entry, as in a configuration file of OpenVPN, such as "route-nopull" or "verb 4". Don't enter passwords: these texts are visible to everyone who can see the configuration.`}
          />
        </Stack>
      </OptionalFieldset>
    </>
  )
}

/** VyOS crashes at the commit if an interface without a MAC address has one of
 * these, and the second can't even be removed again. */
const NEEDS_MAC = ['noLinkLocal', 'eui64Prefixes', 'interfaceId'] as const

const BRIDGE_ADDRESSES = ['bridgeStart', 'bridgeStop', 'bridgeMask', 'bridgeGateway', 'bridgeDisabled'] as const

const UNUSED = 'VyOS stores this value, but the current versions do nothing with it.'
