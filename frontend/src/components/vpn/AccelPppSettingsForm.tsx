import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useIsSince } from '../../hooks/useIsSince'
import { usePkiNames } from '../../hooks/usePkiNames'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { descriptionError, hostAddressError, ipAddressError, numberError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import {
  accelPppPath,
  accelPppSettingsToOps,
  type AccelPpp,
  type AccelPppKind,
  type AccelPppSettings,
  type L2tpIpsec,
} from '../../lib/vpnAccelPppForm'
import { cryptoGroupPath, parseEspGroups, parseIkeGroups } from '../../lib/vpnCryptoForm'
import { ipsecPath, parseIpsec } from '../../lib/vpnIpsecForm'
import { fieldOf, keptEntries, missingError, type FormState } from '../../lib/formFields'
import { hostNameError } from '../../lib/vpnFields'
import CheckField from '../CheckField'
import CheckGroupField from '../CheckGroupField'
import Fieldset from '../Fieldset'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import OfferDelaysField from './OfferDelaysField'
import X509Fields, { CertificateField } from './X509Fields'

const NEGOTIATION = ['deny', 'allow', 'prefer', 'require']

interface AccelPppSettingsFormProps {
  kind: AccelPppKind
  name: string
  server: QueuedNode<AccelPpp>
  /** The names of the pools that will exist after the commit. */
  pools: string[]
  ipv6Pools: string[]
}

/** What only works after a restart of the PPPoE server, which reloads it for other changes. From 2026.11,
 * VyOS restarts it for the ID of the peer too, see below. */
const NEEDS_RESTART = [
  'defaultIpv6Pool',
  'ipv6',
  'ipv6Id',
  'ipv6AcceptPeerId',
  'scriptPreUp',
  'scriptUp',
  'scriptDown',
  'scriptChange',
] as const

export default function AccelPppSettingsForm(props: AccelPppSettingsFormProps) {
  const { kind, name, server, pools, ipv6Pools } = props
  const isIpoe = kind === 'ipoe'
  const restartsForPeerId = useIsSince(2026, 11)

  return (
    <SettingsForm<AccelPppSettings>
      target={name}
      long
      saved={server}
      committed={server.committed}
      toOps={(before, after) => accelPppSettingsToOps(kind, before, after)}
    >
      {(form) => {
        const { values } = form
        const field = fieldOf(form)
        const { committed } = server
        const isPppoe = kind === 'pppoe'
        const needsRestart =
          isPppoe &&
          (NEEDS_RESTART.some((key) => values[key] !== committed[key]) ||
            (!restartsForPeerId && values.ipv6PeerId !== committed.ipv6PeerId))
        // PPPoE restarts for the address of RADIUS for changes, and from 2026.11 for the ID of the peer.
        const restarts =
          isPppoe &&
          (values.changeAddress !== committed.changeAddress ||
            values.changePort !== committed.changePort ||
            values.changeKey !== undefined ||
            (restartsForPeerId && (values.ipv6PeerId !== committed.ipv6PeerId || values.ipv6PeerSecret !== undefined)))
        return (
          <Stack gap="sm">
            {restarts && (
              <Alert color="yellow" py="xs">
                This change restarts the PPPoE server and cuts everyone off. If you reach this app through it, use Safe
                apply.
              </Alert>
            )}
            {needsRestart && (
              <Alert color="yellow" py="xs">
                IPv6 and scripts only start to work after a restart: also change a pool, or run restart pppoe-server on
                the router.
              </Alert>
            )}
            <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
            <AuthenticationFields {...form} kind={kind} />
            {kind === 'l2tp' && <L2tpFields {...form} />}
            {kind === 'sstp' && <SstpFields {...form} />}
            {kind === 'pppoe' && <PppoeFields {...form} />}
            <Fieldset legend="Addresses">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                {(kind === 'l2tp' || kind === 'pptp') && <OutsideAddressField {...form} />}
                {isIpoe ? <GatewaysField {...form} /> : <GatewayField {...form} />}
                <SelectField
                  label="Default IPv4 pool"
                  options={pools}
                  empty="None"
                  {...field('defaultPool')}
                  error={missingError(values.defaultPool, pools, 'pool')}
                  hint="The pool for clients that don't get another one from the RADIUS server."
                />
                <SelectField
                  label="Default IPv6 pool"
                  options={ipv6Pools}
                  empty="None"
                  {...field('defaultIpv6Pool')}
                  hint={isIpoe ? undefined : 'IPv6 also has to be allowed, in the PPP options.'}
                />
                <ListField
                  label="DNS servers"
                  placeholder="none"
                  {...field('nameServers')}
                  check={(server) => ipAddressError(server)}
                  error={dnsError(values.nameServers)}
                />
                {!isIpoe && (
                  <ListField
                    label="WINS servers"
                    placeholder="none"
                    {...field('winsServers')}
                    check={(server) => ipAddressError(server, 'IPv4')}
                    error={values.winsServers.length > 2 && 'VyOS accepts at most two.'}
                  />
                )}
              </SimpleGrid>
            </Fieldset>
            {isIpoe && <LeaseFields {...form} />}
            <LimitFields {...form} kind={kind} />
            <PppFields {...form} kind={kind} />
            {!isIpoe && <Ipv6IdFields {...form} kind={kind} />}
            <ScriptFields {...form} />
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

function dnsError(servers: string[]) {
  const ipv6 = servers.filter((server) => server.includes(':')).length
  return (ipv6 > 3 || servers.length - ipv6 > 2) && 'VyOS accepts at most two IPv4 and three IPv6 servers.'
}

type FormProps = FormState<AccelPppSettings>

export function OutsideAddressField(form: FormProps) {
  const { outsideAddress, ipsec } = form.values
  const required = ipsec.mode !== ''
  return (
    <TextField
      label="Outside address"
      required={required}
      placeholder="203.0.113.1"
      {...fieldOf(form)('outsideAddress')}
      error={
        (form.submitted && required && !outsideAddress.trim() && 'Enter the address. IPsec needs it.') ||
        ipAddressError(outsideAddress, 'IPv4')
      }
      hint="The address of this router that clients connect to."
    />
  )
}

export function GatewayField(form: FormProps) {
  return (
    <TextField
      label="Gateway address"
      placeholder="192.168.50.1"
      {...fieldOf(form)('gatewayAddress')}
      error={ipAddressError(form.values.gatewayAddress, 'IPv4')}
      hint="The address of this router inside the VPN, which clients with IPv4 need. It must not be in a pool."
    />
  )
}

/** For IPoE, whose clients also learn the size of their network from it. */
function GatewaysField(form: FormProps) {
  return (
    <ListField
      label="Gateway addresses"
      placeholder="100.64.0.1/24"
      {...fieldOf(form)('gatewayAddresses')}
      check={gatewayError}
      hint="The addresses of this router, one in the network of each pool. An interface with a network of its own doesn't need one."
    />
  )
}

const gatewayError = (address: string) =>
  address.includes('/') && !address.includes(':')
    ? hostAddressError(address)
    : 'Enter an address with its prefix length, such as 100.64.0.1/24.'

export function NoAuthWarning({ authMode, isIpoe }: { authMode: string; isIpoe?: boolean }) {
  if (authMode !== 'noauth') return null
  return (
    <Alert color="red" py="xs">
      {isIpoe
        ? 'Every device that is plugged in gets an address and can use the connection.'
        : 'Everyone who reaches this router can connect, without a password.'}
    </Alert>
  )
}

/** Accepts more than `noauth` does: users who have to send a password can. */
export function AnyLoginField(form: FormProps) {
  const { anyLogin } = form.values
  return (
    <>
      <CheckField
        label="Accept every user name and password"
        {...fieldOf(form)('anyLogin')}
        hint="For customers whose routers have to send a login."
      />
      {anyLogin && (
        <Alert color="red" py="xs">
          Nobody is checked, and fixed addresses and speed limits of users don't count. If you switch this off again,
          VyOS still accepts everyone until the server restarts.
        </Alert>
      )}
    </>
  )
}

function AuthenticationFields({ kind, ...form }: FormProps & { kind: AccelPppKind }) {
  const { values } = form
  const field = fieldOf(form)
  const isIpoe = kind === 'ipoe'

  return (
    <Fieldset legend="Authentication">
      <Stack gap="xs">
        <SelectField
          label="Method"
          options={['local', 'radius', 'noauth']}
          empty="Default (local)"
          {...field('authMode')}
          hint={`local checks the ${isIpoe ? 'devices' : 'users'} above, and radius asks the RADIUS servers.`}
        />
        <NoAuthWarning authMode={values.authMode} isIpoe={isIpoe} />
        {kind === 'pppoe' && ['', 'local'].includes(values.authMode) && <AnyLoginField {...form} />}
        {!isIpoe && form.hasField(values, 'protocols') && (
          <CheckGroupField
            label="Allowed protocols"
            options={['pap', 'chap', 'mschap', 'mschap-v2']}
            hint="Without a choice, all four are allowed. mschap-v2 is the strongest."
            {...field('protocols')}
          />
        )}
        {!isIpoe && form.hasField(values, 'protocols') && (!values.protocols.length || values.protocols.includes('pap')) && (
          <Alert color="yellow" py="xs">
            pap sends the password as plain text.
          </Alert>
        )}
        <OptionalFieldset
          legend="RADIUS"
          empty={!values.radiusInterval && !values.radiusTimeout && !values.radiusNasIdentifier}
        >
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <TextField
              label="Timeout (seconds)"
              inputMode="numeric"
              placeholder="3"
              {...field('radiusTimeout')}
              error={numberError(values.radiusTimeout, 1, 60)}
            />
            <TextField
              label="Report every (seconds)"
              inputMode="numeric"
              placeholder="never"
              {...field('radiusInterval')}
              error={numberError(values.radiusInterval, 1, 3600)}
              hint="How often the server is told how much a client used so far."
            />
            <TextField
              label="NAS identifier"
              placeholder="none"
              {...field('radiusNasIdentifier')}
              hint="The name that this router gives itself."
            />
          </SimpleGrid>
        </OptionalFieldset>
        <RadiusFields {...form} kind={kind} />
        <RadiusLimitFields {...form} />
        <RadiusChangeFields {...form} kind={kind} />
      </Stack>
    </Fieldset>
  )
}

function RadiusFields({ kind, ...form }: FormProps & { kind: AccelPppKind }) {
  const { values } = form
  const field = fieldOf(form)
  const { radiusTries, radiusReportTimeout, radiusReportJitter, radiusSourceAddress, radiusNasAddress } = values
  const { radiusPortId, radiusSigns, radiusNeedsSignature } = values
  const texts = [radiusTries, radiusReportTimeout, radiusReportJitter, radiusSourceAddress, radiusNasAddress, values.calledId]

  return (
    <OptionalFieldset
      legend="RADIUS: other options"
      empty={texts.every((text) => text === '') && !radiusPortId && !radiusSigns && !radiusNeedsSignature}
    >
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <TextField
            label="Tries"
            inputMode="numeric"
            placeholder="3"
            {...field('radiusTries')}
            error={numberError(radiusTries, 1, 20)}
            hint="How often a server is asked before it counts as failed."
          />
          <TextField
            label="End without reports (seconds)"
            inputMode="numeric"
            placeholder="3"
            {...field('radiusReportTimeout')}
            error={numberError(radiusReportTimeout, 0, 60)}
            hint="A session ends if no server takes its reports for this long. 0 keeps it."
          />
          <TextField
            label="Spread reports (seconds)"
            inputMode="numeric"
            placeholder="none"
            {...field('radiusReportJitter')}
            error={numberError(radiusReportJitter, 1, 60)}
            hint="Moves each report by a random time up to this, so that they don't all come at once."
          />
          <TextField
            label="Send from address"
            placeholder="automatic"
            {...field('radiusSourceAddress')}
            error={ipAddressError(radiusSourceAddress, 'IPv4')}
            hint="The address of this router that the RADIUS server knows."
          />
          <TextField
            label="NAS address"
            placeholder="none"
            {...field('radiusNasAddress')}
            error={ipAddressError(radiusNasAddress, 'IPv4')}
            hint="The address that this router tells the RADIUS server as its own."
          />
          {kind === 'pppoe' && (
            <SelectField
              label="Called station"
              options={['ifname', 'ifname:mac']}
              labels={{ ifname: 'Interface', 'ifname:mac': 'Interface and MAC address' }}
              empty="Default"
              {...field('calledId')}
              hint="How the RADIUS server is told where a client connects (Called-Station-Id)."
            />
          )}
        </SimpleGrid>
        <CheckField
          label="Sign the requests"
          {...field('radiusSigns')}
          hint="Protects against forged answers (Message-Authenticator)."
        />
        <CheckField
          label="Only accept signed answers"
          {...field('radiusNeedsSignature')}
          hint="Sign the requests too, or the server may leave the signature out, and nobody can connect."
        />
        <CheckField
          label="Tell the server the interface of a client"
          {...field('radiusPortId')}
          hint="Sends its name with the sign-in (NAS-Port-Id)."
        />
      </Stack>
    </OptionalFieldset>
  )
}

function RadiusLimitFields(form: FormProps) {
  const { values } = form
  const field = fieldOf(form)
  const { radiusLimits, radiusLimitAttribute, radiusLimitVendor, radiusLimitFactor } = values
  const factor = radiusLimitFactor.trim()

  return (
    <OptionalFieldset
      legend="RADIUS: speed limits"
      empty={!radiusLimits && !radiusLimitAttribute && !radiusLimitVendor && !radiusLimitFactor}
    >
      <Stack gap="xs">
        <CheckField label="Take the speed limit of each user from RADIUS" {...field('radiusLimits')} />
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <TextField
            label="Attribute"
            placeholder="Filter-Id"
            {...field('radiusLimitAttribute')}
            hint="The part of the answer that has the limit."
          />
          <TextField
            label="Vendor"
            placeholder="none"
            {...field('radiusLimitVendor')}
            hint="If the attribute belongs to one, such as Cisco."
          />
          <TextField
            label="Factor"
            inputMode="decimal"
            placeholder="1"
            {...field('radiusLimitFactor')}
            error={
              factor !== '' &&
              !(/^\d+(\.\d+)?$/.test(factor) && Number(factor) >= 0.001 && Number(factor) <= 1000) &&
              'Enter a number from 0.001 to 1000.'
            }
            hint="Limits are multiplied by it, such as 0.001 for a server that counts in bit/s."
          />
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

function RadiusChangeFields({ kind, ...form }: FormProps & { kind: AccelPppKind }) {
  const { values } = form
  const field = fieldOf(form)
  const { changeAddress, changePort, changeKey, isSet } = values
  const hasKey = changeKey === undefined ? isSet.changeKey : !!changeKey?.trim()

  return (
    <OptionalFieldset
      legend="RADIUS: changes during a session"
      empty={!changeAddress && !changePort && !changeKey && !isSet.changeKey}
    >
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <TextField
          label="Listen on address"
          placeholder="none"
          {...field('changeAddress')}
          error={ipAddressError(changeAddress, 'IPv4')}
          hint="An address of this router. The RADIUS server can then change or end sessions (CoA). Let only that server reach it."
        />
        <TextField
          label="Port"
          inputMode="numeric"
          placeholder="1700"
          {...field('changePort')}
          error={numberError(changePort, 1, 65535)}
        />
        <SecretField
          label="Key for changes"
          placeholder="none"
          {...field('changeKey')}
          isSet={isSet.changeKey}
          path={accelPppPath(kind, 'authentication', 'radius', 'dynamic-author', 'key')}
          error={changeAddress.trim() !== '' && !hasKey && 'Enter the key that the RADIUS server uses for it.'}
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}

/** Whether IPsec itself will be on after the commit, and its groups then. */
function useIpsecChoices() {
  const { rows, node } = useQueuedConfig('vpn')
  return {
    ipsecIsOn: node(parseIpsec, ipsecPath()).enabled,
    ikeGroups: keptEntries(rows(parseIkeGroups, (group) => cryptoGroupPath('ike-group', group.name))),
    espGroups: keptEntries(rows(parseEspGroups, (group) => cryptoGroupPath('esp-group', group.name))),
  }
}

function L2tpFields(form: FormProps) {
  const { values, submitted } = form
  const field = fieldOf(form)

  return (
    <>
      <L2tpIpsecFields {...field('ipsec')} submitted={submitted} />
      <OptionalFieldset
        legend="L2TP server name"
        empty={!values.lnsHostName && !values.lnsSecret && !values.isSet.lnsSecret}
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Host name"
            placeholder="none"
            {...field('lnsHostName')}
            error={hostNameError(values.lnsHostName)}
            hint="The name that this router tells the clients."
          />
          <SecretField
            label="Shared secret"
            placeholder="none"
            {...field('lnsSecret')}
            isSet={values.isSet.lnsSecret}
            path={accelPppPath('l2tp', 'lns', 'shared-secret')}
            hint="Clients need it to open the L2TP tunnel. It doesn't replace the secret for IPsec."
          />
        </SimpleGrid>
      </OptionalFieldset>
    </>
  )
}

interface L2tpIpsecFieldsProps {
  value: L2tpIpsec
  onChange: (value: L2tpIpsec) => void
  submitted: boolean
}

export function L2tpIpsecFields(props: L2tpIpsecFieldsProps) {
  const { value, onChange, submitted } = props
  const { ipsecIsOn, ikeGroups, espGroups } = useIpsecChoices()
  const { mode, secret, isSet, ikeGroup, espGroup } = value
  const path = accelPppPath('l2tp', 'ipsec-settings', 'authentication')

  return (
    <Fieldset legend="IPsec">
      <Stack gap="xs">
        <SelectField
          label="Protect with"
          options={['pre-shared-secret', 'x509']}
          empty="Nothing"
          value={mode}
          onChange={(mode) => onChange({ ...value, mode })}
          hint="Nothing removes all IPsec settings of L2TP."
        />
        {mode && !ipsecIsOn && (
          <Alert color="yellow" py="xs">
            IPsec is off, so L2TP runs without this protection. Switch it on under IPsec Settings.
          </Alert>
        )}
        {!mode && (
          <Alert color="yellow" py="xs">
            L2TP doesn't protect the traffic itself. Without IPsec, others can read it.
          </Alert>
        )}
        {mode === 'x509' && (
          <X509Fields
            value={value.x509}
            onChange={(x509) => onChange({ ...value, x509 })}
            path={[...path, 'x509']}
            submitted={submitted}
            caRequired
            caHint="The CA of this certificate, and those that signed the certificates of the clients. Every client needs one. Add them under PKI."
          />
        )}
        {mode === 'pre-shared-secret' && (
          <SecretField
            label="Pre-shared secret"
            required
            value={secret}
            onChange={(secret) => onChange({ ...value, secret })}
            isSet={isSet.secret}
            path={[...path, 'pre-shared-secret']}
            error={submitted && !isSet.secret && !secret?.trim() && 'Enter the secret.'}
            hint="All clients need it, in addition to their password."
          />
        )}
        {mode && (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="IKE group"
              options={ikeGroups.map((group) => group.name)}
              empty="Built-in"
              value={ikeGroup}
              onChange={(ikeGroup) => onChange({ ...value, ikeGroup })}
              error={missingError(ikeGroup, ikeGroups.map((group) => group.name), 'IKE group')}
              hint="The built-in proposals are old and weak, but every client knows them. Add groups under IPsec Crypto Groups."
            />
            <SelectField
              label="ESP group"
              options={espGroups.map((group) => group.name)}
              empty="Built-in"
              value={espGroup}
              onChange={(espGroup) => onChange({ ...value, espGroup })}
              error={missingError(espGroup, espGroups.map((group) => group.name), 'ESP group')}
              hint="How the traffic is encrypted, by default with the same weak choice as for IKE."
            />
            <TextField
              label="IKE lifetime (seconds)"
              inputMode="numeric"
              placeholder="3600"
              value={value.ikeLifetime}
              onChange={(ikeLifetime) => onChange({ ...value, ikeLifetime })}
              error={numberError(value.ikeLifetime, 30, 86400)}
              hint="Only without a group, which has its own."
            />
            <TextField
              label="ESP lifetime (seconds)"
              inputMode="numeric"
              placeholder="3600"
              value={value.espLifetime}
              onChange={(espLifetime) => onChange({ ...value, espLifetime })}
              error={numberError(value.espLifetime, 30, 86400)}
              hint="Only without a group, which has its own."
            />
          </SimpleGrid>
        )}
      </Stack>
    </Fieldset>
  )
}

export function SstpCertificateFields(form: FormProps) {
  const { cas } = usePkiNames()
  const { values, submitted } = form
  const field = fieldOf(form)

  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <CertificateField {...field('certificate')} submitted={submitted} />
      <SelectField
        label="CA certificate"
        required
        options={cas}
        empty={cas.length > 0 ? 'Choose a CA' : 'No CA yet'}
        {...field('caCertificate')}
        error={submitted && !values.caCertificate && 'Choose a CA. Add one under PKI first if there is none.'}
        hint="The CA that signed the certificate, from PKI."
      />
    </SimpleGrid>
  )
}

function SstpFields(form: FormProps) {
  const { values } = form
  const field = fieldOf(form)

  return (
    <Fieldset legend="TLS">
      <Stack gap="xs">
        <SstpCertificateFields {...form} />
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Port"
            inputMode="numeric"
            placeholder="443"
            {...field('port')}
            error={numberError(values.port, 1, 65535)}
            hint="No other service can use the same port, such as the HTTPS API."
          />
          <TextField
            label="Host name"
            placeholder="any"
            {...field('hostName')}
            error={hostNameError(values.hostName)}
            hint="Only clients that connect to this name are accepted."
          />
        </SimpleGrid>
      </Stack>
    </Fieldset>
  )
}

function PppoeFields(form: FormProps) {
  const { values } = form
  const field = fieldOf(form)

  return (
    <Fieldset legend="How clients find the server">
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Name of this server"
            placeholder="vyos-ac"
            {...field('concentrator')}
            error={
              values.concentrator.trim() !== '' &&
              !/^[-\w]{1,100}$/.test(values.concentrator.trim()) &&
              'Use only letters, digits, - and _.'
            }
            hint="Clients can ask for a server with a certain name (access concentrator)."
          />
          <SelectField
            label="Same user twice"
            options={['replace', 'deny', 'disable']}
            labels={{ replace: 'End the first session', deny: 'Refuse the second one', disable: 'Allow both' }}
            empty="Default (end the first session)"
            {...field('sameUser')}
          />
          <ListField
            label="Service names"
            placeholder="any"
            {...field('serviceNames')}
            check={(name) => (/^[a-zA-Z0-9-]{1,100}$/.test(name) ? undefined : 'Use only letters, digits and -.')}
            hint="With any, clients have to ask for one of them."
          />
        </SimpleGrid>
        <CheckField
          label="Also accept clients that ask for no service name"
          {...field('blankService')}
          hint="Only matters with service names."
        />
        <CheckField
          label="Also accept clients that ask for another service name"
          {...field('anyService')}
          hint="Only matters with service names."
        />
        <OfferDelaysField value={values.offerDelays} onChange={field('offerDelays').onChange} submitted={form.submitted} />
      </Stack>
    </Fieldset>
  )
}

function LeaseFields(form: FormProps) {
  const { values } = form
  const field = fieldOf(form)
  const keys = ['leaseTime', 'maxLeaseTime', 'renewTime', 'rebindTime', 'idleTimeout'] as const
  const time = (label: string, key: (typeof keys)[number], usual: string, hint: string) => (
    <TextField
      label={label}
      inputMode="numeric"
      placeholder={usual}
      {...field(key)}
      error={key === 'idleTimeout' ? numberError(values[key], 0, 86400) : numberError(values[key], 1, 2147483647)}
      hint={hint}
    />
  )

  return (
    <OptionalFieldset
      legend={field('leaseTime').hidden ? 'User names' : 'Leases and user names'}
      empty={keys.every((key) => !values[key]) && !values.luaFile}
    >
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          {time('Lease (seconds)', 'leaseTime', '600', 'How long a device can use its address without asking again.')}
          {time('Renew after (seconds)', 'renewTime', 'half the lease', 'When a device asks to keep its address.')}
          {time(
            'Ask others after (seconds)',
            'rebindTime',
            '7/8 of the lease',
            'When a device asks every server, because this one did not answer. If it is not between the renewal and the lease, the server changes the times.',
          )}
          {time(
            'End session after (seconds)',
            'maxLeaseTime',
            'lease and a tenth',
            'When the router forgets a device that did not renew its lease.',
          )}
          {time('End idle session (seconds)', 'idleTimeout', 'never', 'For devices that send nothing for this long.')}
          <TextField
            label="Lua file"
            placeholder="none"
            {...field('luaFile')}
            error={
              values.luaFile.trim() !== '' &&
              !/^\/config\/scripts\/[^\s'"]+$/.test(values.luaFile.trim()) &&
              'Enter a file such as /config/scripts/names.lua.'
            }
            hint="A script on the router whose functions make a user name for RADIUS. Each interface names its function."
          />
        </SimpleGrid>
      </Stack>
    </OptionalFieldset>
  )
}

function LimitFields({ kind, ...form }: FormProps & { kind: AccelPppKind }) {
  const { values } = form
  const field = fieldOf(form)
  const [minMtu, maxMtu] = kind === 'sstp' ? [68, 1500] : [128, 16384]
  const threads = values.threadCount.trim()
  const rate = values.connectionLimit.trim()

  return (
    <Fieldset legend="Limits">
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <TextField
          // VyOS calls this the number of sessions, but accel-ppp only limits how
          // many are starting.
          label="Sign-ins at once"
          hint="How many clients can be signing in at the same moment. It does not limit how many are connected."
          inputMode="numeric"
          placeholder="no limit"
          {...field('maxSessions')}
          error={numberError(values.maxSessions, 0, 65535)}
        />
        {kind !== 'ipoe' && (
          <TextField
            label="MTU"
            inputMode="numeric"
            placeholder={{ l2tp: '1436', pptp: '1436', sstp: '1500', pppoe: '1492' }[kind]}
            {...field('mtu')}
            error={numberError(values.mtu, minMtu, maxMtu)}
          />
        )}
        <SuggestField
          label="Threads"
          placeholder="all"
          suggestions={['all', 'half']}
          {...field('threadCount')}
          error={
            !['all', 'half'].includes(threads) &&
            numberError(threads, 1, 512) &&
            'Enter all, half or a number from 1 to 512.'
          }
          hint="How many processor cores the server uses."
        />
        <TextField
          label="New connections"
          placeholder="no limit"
          {...field('connectionLimit')}
          error={rate && !/^\d+\/(min|sec)$/.test(rate) && 'Enter a rate like 1/min or 60/sec.'}
          hint="How many each client address can open, such as 1/min."
        />
        <TextField
          label="Burst"
          inputMode="numeric"
          placeholder="none"
          {...field('limitBurst')}
          hint="How many new connections can come at once before the limit counts."
        />
        <TextField label="Block for (seconds)" inputMode="numeric" placeholder="none" {...field('limitTimeout')} />
      </SimpleGrid>
    </Fieldset>
  )
}

function PppFields({ kind, ...form }: FormProps & { kind: AccelPppKind }) {
  const { values } = form
  const field = fieldOf(form)
  const isIpoe = kind === 'ipoe'
  const texts = [
    values.minMtu,
    values.mru,
    values.mppe,
    values.echoInterval,
    values.echoFailure,
    values.echoTimeout,
    values.ipv4,
    values.ipv6,
    values.fwmark,
    values.logLevel,
    values.interfaceCache,
  ]

  return (
    <OptionalFieldset
      legend={isIpoe ? 'Other options' : 'PPP and other options'}
      empty={texts.every((text) => text === '') && !values.noCcp && !values.snmp}
    >
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          {!isIpoe && <PppNegotiationFields {...form} kind={kind} />}
          <TextField
            label="Shaper firewall mark"
            inputMode="numeric"
            placeholder="none"
            {...field('fwmark')}
            error={numberError(values.fwmark, 1, 2147483647)}
            hint="Traffic with this mark doesn't count for the speed limits of the users."
          />
          {!isIpoe && <PppEchoFields {...form} />}
          <SelectField
            label="Log level"
            options={['0', '1', '2', '3', '4', '5']}
            empty="Default (3)"
            {...field('logLevel')}
            hint="0 logs nothing, 5 everything."
          />
          {!isIpoe && (
            <TextField
              label="Interfaces kept ready"
              inputMode="numeric"
              placeholder="none"
              {...field('interfaceCache')}
              error={numberError(values.interfaceCache, 1, 256000)}
              hint="Reuses the interfaces of ended sessions, which helps if many clients come and go."
            />
          )}
        </SimpleGrid>
        {!isIpoe && (
          <CheckField
            label="No PPP compression (CCP)"
            {...field('noCcp')}
            hint="Some clients have problems with it."
          />
        )}
        <CheckField label="SNMP master agent" {...field('snmp')} hint="The server answers SNMP requests itself." />
      </Stack>
    </OptionalFieldset>
  )
}

function PppNegotiationFields({ kind, ...form }: FormProps & { kind: AccelPppKind }) {
  const { values } = form
  const field = fieldOf(form)

  return (
    <>
      <SelectField
        label="MPPE encryption"
        options={['require', 'prefer', 'deny']}
        empty="Default (prefer)"
        {...field('mppe')}
        hint="The encryption of PPP itself. It is weak, so it doesn't replace IPsec or TLS."
      />
      <SelectField
        label="IPv4"
        options={NEGOTIATION}
        empty="Default"
        {...field('ipv4')}
        hint="allow leaves it to the client, prefer asks for it, and require ends the session without it."
      />
      <SelectField label="IPv6" options={NEGOTIATION} empty="Default (deny)" {...field('ipv6')} />
      <TextField
        label="Minimum MTU"
        inputMode="numeric"
        placeholder={kind === 'pppoe' ? '1280' : 'none'}
        {...field('minMtu')}
        error={numberError(values.minMtu, 68, 65535)}
      />
      <TextField
        label="MRU"
        inputMode="numeric"
        placeholder="automatic"
        {...field('mru')}
        error={numberError(values.mru, 68, 65535)}
        hint="The biggest packet that this router accepts from a client."
      />
    </>
  )
}

function PppEchoFields(form: FormProps) {
  const { values } = form
  const field = fieldOf(form)
  const positiveError = (value: string) => numberError(value, 0, Number.MAX_SAFE_INTEGER) && 'Enter a number.'

  return (
    <>
      <TextField
        label="Echo interval (seconds)"
        inputMode="numeric"
        placeholder="30"
        {...field('echoInterval')}
        error={positiveError(values.echoInterval)}
        hint="How often the router checks whether a client is still there."
      />
      <TextField
        label="Echo failures"
        inputMode="numeric"
        placeholder="3"
        {...field('echoFailure')}
        error={positiveError(values.echoFailure)}
        hint="How many missing answers end the session."
      />
      <TextField
        label="Echo timeout (seconds)"
        inputMode="numeric"
        placeholder="0"
        {...field('echoTimeout')}
        error={positiveError(values.echoTimeout)}
      />
    </>
  )
}

const interfaceIdError = (input: string, words: string[]) =>
  input.trim() !== '' &&
  !words.includes(input.trim()) &&
  // VyOS only accepts decimal digits here.
  !/^\d+(:\d+){3}$/.test(input.trim()) &&
  `Enter ${words.join(', ')} or four numbers like 0:0:0:1.`

function Ipv6IdFields({ kind, ...form }: FormProps & { kind: AccelPppKind }) {
  const { values } = form
  const field = fieldOf(form)
  const { ipv6Id, ipv6PeerId, ipv6PeerSecret, ipv6AcceptPeerId, isSet } = values
  const secret = ipv6PeerSecret?.trim()

  return (
    <OptionalFieldset
      legend="IPv6 interface IDs"
      empty={!ipv6Id && !ipv6PeerId && !ipv6PeerSecret && !ipv6AcceptPeerId && !isSet.ipv6PeerSecret}
    >
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
          <SuggestField
            label="Of this router"
            placeholder="automatic"
            suggestions={['random']}
            {...field('ipv6Id')}
            error={interfaceIdError(ipv6Id, ['random'])}
            hint="The second half of its IPv6 address."
          />
          <SuggestField
            label="Of a client"
            placeholder="automatic"
            suggestions={['random', 'ipv4-addr', 'calling-sid']}
            {...field('ipv6PeerId')}
            error={interfaceIdError(ipv6PeerId, ['random', 'ipv4-addr', 'calling-sid'])}
            hint="ipv4-addr takes it from the IPv4 address of the client, and calling-sid from where it calls."
          />
          <SecretField
            label="Secret for calling-sid"
            placeholder="none"
            {...field('ipv6PeerSecret')}
            isSet={isSet.ipv6PeerSecret}
            path={accelPppPath(kind, 'ppp-options', 'ipv6-peer-interface-id-secret')}
            error={
              secret && !/^[!-~]{16,128}$/.test(secret) && 'Enter 16 to 128 letters, digits or signs without spaces.'
            }
            hint="VyOS needs it for calling-sid, so that nobody can guess the addresses."
          />
        </SimpleGrid>
        <CheckField label="Let clients choose their own" {...field('ipv6AcceptPeerId')} />
      </Stack>
    </OptionalFieldset>
  )
}

function ScriptFields(form: FormProps) {
  const { scriptPreUp, scriptUp, scriptDown, scriptChange } = form.values
  const field = fieldOf(form)

  return (
    <OptionalFieldset legend="Scripts" empty={!scriptPreUp && !scriptUp && !scriptDown && !scriptChange}>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Before a session starts"
          placeholder="/config/scripts/pre-up.sh"
          {...field('scriptPreUp')}
          hint="Scripts have to exist on the router and be executable."
        />
        <TextField label="After a session started" placeholder="/config/scripts/up.sh" {...field('scriptUp')} />
        <TextField label="After a session ended" placeholder="/config/scripts/down.sh" {...field('scriptDown')} />
        <TextField
          label="When RADIUS changes a session"
          placeholder="/config/scripts/change.sh"
          {...field('scriptChange')}
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}
