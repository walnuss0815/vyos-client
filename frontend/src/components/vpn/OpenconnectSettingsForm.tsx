import { Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { ipAddressError, numberError, prefixError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import { fieldOf, type FormState } from '../../lib/formFields'
import { anyPrefixError } from '../../lib/vpnFields'
import {
  openconnectPath,
  openconnectSettingsToOps,
  SIGN_IN_MODES,
  signInFields,
  signInOf,
  type Openconnect,
  type OpenconnectSettings,
} from '../../lib/vpnOpenconnectForm'
import CheckField from '../CheckField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import X509Fields from './X509Fields'

type FormProps = FormState<OpenconnectSettings>

export default function OpenconnectSettingsForm({ server }: { server: QueuedNode<Openconnect> }) {
  return (
    <SettingsForm<OpenconnectSettings>
      target="OpenConnect"
      long
      saved={server}
      committed={server.committed}
      toOps={openconnectSettingsToOps}
    >
      {(form) => (
        <Stack gap="sm">
          <SignInFields {...form} />
          <OpenconnectTlsFields {...form} />
          <NetworkFields {...form} />
          <ListenFields {...form} />
          <ScriptFields {...form} />
        </Stack>
      )}
    </SettingsForm>
  )
}

export function SignInModeField({ values, update, submitted, hasField }: FormProps) {
  const mode = signInOf(values)
  const hasCertificate = hasField(values, 'certificateLogin')

  function onChange(mode: string) {
    const fields = signInFields(mode)
    update('localMode', fields.localMode)
    update('radius', fields.radius)
    update('certificateLogin', fields.certificateLogin)
    update('certificateField', fields.certificateField)
    // VyOS only accepts it together with the RADIUS sign-in.
    if (!fields.radius) update('radiusAccounting', false)
  }

  return (
    <SelectField
      label="Clients sign in with"
      required
      options={hasCertificate ? SIGN_IN_MODES : SIGN_IN_MODES.filter((other) => other !== 'certificate')}
      empty="Choose a method"
      value={mode}
      onChange={onChange}
      error={submitted && !mode && 'Choose a method.'}
      hint={`otp is a one-time code, and password-otp needs both. These use the users on this router.${hasCertificate ? ' certificate needs a certificate on each client.' : ''}`}
    />
  )
}

function SignInFields(form: FormProps) {
  const { values } = form
  const field = fieldOf(form)
  const userField = values.certificateField.trim()

  return (
    <Fieldset legend="Authentication">
      <Stack gap="xs">
        <SignInModeField {...form} />
        {values.certificateLogin && (
          <SuggestField
            label="User name in the certificate"
            suggestions={['cn', 'uid']}
            {...field('certificateField')}
            error={
              userField && !/^(\d{1,5}(\.\d{1,5})*|cn|uid)$/.test(userField) && 'Enter cn, uid or an OID like 2.5.4.3.'
            }
            hint="Which field of the certificate has the name of the user."
          />
        )}
        {(values.radius || values.radiusTimeout || values.radiusGroupconfig || values.radiusSourceAddress) && (
          <>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="RADIUS timeout (seconds)"
                inputMode="numeric"
                placeholder="2"
                {...field('radiusTimeout')}
                error={numberError(values.radiusTimeout, 1, 240)}
              />
              <TextField
                label="Send to RADIUS from address"
                placeholder="automatic"
                {...field('radiusSourceAddress')}
                error={ipAddressError(values.radiusSourceAddress, 'IPv4')}
                hint="The address of this router that the RADIUS server knows."
              />
            </SimpleGrid>
            <CheckField
              label="Take the settings of each user from RADIUS"
              {...field('radiusGroupconfig')}
              hint="Such as routes and DNS servers. Files with settings for single users are ignored then."
            />
          </>
        )}
        {(values.radius || values.radiusAccounting) && (
          <CheckField
            label="Report sessions to the accounting servers"
            {...field('radiusAccounting')}
            hint="Needs an accounting server from the list above."
          />
        )}
        <ListField
          label="Groups to choose from"
          placeholder="none"
          {...field('groups')}
          hint="Clients can choose one when they connect. A name for people can follow in brackets: sales[Sales team]."
        />
        <SettingsFileFields {...form} />
      </Stack>
    </Fieldset>
  )
}

const filePathError = (path: string) =>
  path.trim() !== '' && !path.trim().startsWith('/config/auth/') && 'Has to be below /config/auth/.'

/** Settings for single users or groups, which are in files on the router. */
function SettingsFileFields(form: FormProps) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const { filesFor, filesDirectory, filesDefault, filesDisabled } = values
  const inUse = [filesFor, filesDirectory, filesDefault].some((value) => value.trim() !== '') || filesDisabled

  return (
    <OptionalFieldset legend="Settings for single users or groups" empty={!inUse}>
      <Stack gap="xs">
        <Text size="xs">
          They are in files on the router, in the format of ocserv. This app can't create them. Before the commit, there
          have to be a directory below /config/auth with one file for each user or group, called like it, and another file for
          everyone without one. VyOS rejects the commit if one of the two is missing.
        </Text>
        <SelectField
          label="Files for"
          options={['user', 'group']}
          labels={{ user: 'Users', group: 'Groups, only with radius' }}
          empty="Not used"
          {...field('filesFor')}
          error={
            (submitted && inUse && !filesFor && 'Choose one, or clear the rest.') ||
            (filesFor === 'group' && !values.radius && 'Only possible if clients sign in with radius.')
          }
          hint="With groups to choose from above, the files are ignored."
        />
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Directory"
            placeholder="/config/auth/ocserv"
            {...field('filesDirectory')}
            error={(submitted && inUse && !filesDirectory.trim() && 'Enter the directory.') || filePathError(filesDirectory)}
          />
          <TextField
            label="File for everyone else"
            placeholder="/config/auth/default.conf"
            {...field('filesDefault')}
            error={(submitted && inUse && !filesDefault.trim() && 'Enter the file.') || filePathError(filesDefault)}
          />
        </SimpleGrid>
        <CheckField
          label="Disabled"
          {...field('filesDisabled')}
          hint="VyOS accepts this, but uses the files anyway. To stop using them, clear all of these fields."
        />
      </Stack>
    </OptionalFieldset>
  )
}

export function OpenconnectTlsFields(form: FormProps) {
  const { values, submitted } = form
  return (
    <Fieldset legend="TLS">
      <X509Fields
        {...fieldOf(form)('ssl')}
        path={openconnectPath('ssl')}
        submitted={submitted}
        caRequired={values.certificateLogin}
        caHint="Those that signed the certificates of the clients. Add them under PKI."
      />
    </Fieldset>
  )
}

export function SubnetField(form: FormProps) {
  return (
    <TextField
      label="IPv4 network for clients"
      placeholder="192.168.60.0/24"
      {...fieldOf(form)('subnet')}
      error={prefixError(form.values.subnet, false)}
      hint="Clients get their addresses from it."
    />
  )
}

function NetworkFields(form: FormProps) {
  const { values } = form
  const field = fieldOf(form)

  return (
    <Fieldset legend="Network">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SubnetField {...form} />
        <ListField
          label="Routes"
          placeholder="everything"
          {...field('routes')}
          check={anyPrefixError}
          hint="The networks that clients reach through the VPN. Without one, all their traffic goes through it."
        />
        <TextField
          label="IPv6 network for clients"
          placeholder="2001:db8:60::/48"
          {...field('ipv6Prefix')}
          error={prefixError(values.ipv6Prefix, true)}
        />
        <TextField
          label="IPv6 length for each client"
          inputMode="numeric"
          placeholder="64"
          {...field('ipv6Mask')}
          error={numberError(values.ipv6Mask, 48, 128)}
        />
        <ListField
          label="DNS servers"
          placeholder="none"
          {...field('nameServers')}
          check={(server) => ipAddressError(server)}
        />
        <ListField
          label="Domains for these DNS servers"
          placeholder="all"
          {...field('splitDns')}
          check={(domain) => (/[\s/:]/.test(domain) ? 'Enter a domain like example.com.' : undefined)}
          hint="Clients ask their own DNS servers for all other domains."
        />
        <SelectField
          label="All DNS requests through the VPN"
          options={['yes', 'no']}
          empty="Default (no)"
          {...field('tunnelAllDns')}
          hint="If all traffic goes through the VPN, DNS requests do too."
        />
      </SimpleGrid>
    </Fieldset>
  )
}

function ListenFields(form: FormProps) {
  const { values } = form
  const field = fieldOf(form)

  return (
    <Fieldset legend="Connections">
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Listen address"
            placeholder="0.0.0.0"
            {...field('listenAddress')}
            error={ipAddressError(values.listenAddress, 'IPv4')}
          />
          <SelectField
            label="Oldest TLS version"
            options={['1.0', '1.1', '1.2', '1.3']}
            empty="Default (1.2)"
            {...field('tlsVersion')}
          />
          <TextField
            label="TCP port"
            inputMode="numeric"
            placeholder="443"
            {...field('tcpPort')}
            error={numberError(values.tcpPort, 1, 65535)}
            hint="No other service can use the same port, such as the HTTPS API."
          />
          <TextField
            label="UDP port"
            inputMode="numeric"
            placeholder="443"
            {...field('udpPort')}
            error={numberError(values.udpPort, 1, 65535)}
            hint="For the traffic itself, if the client can reach it. It is faster than TCP."
          />
        </SimpleGrid>
        <CheckField
          label="HTTP security headers"
          {...field('securityHeaders')}
          hint="Tells browsers that open the address to be more careful."
        />
      </Stack>
    </Fieldset>
  )
}

function ScriptFields(form: FormProps) {
  const { scriptConnect, scriptDisconnect } = form.values
  const field = fieldOf(form)

  return (
    <OptionalFieldset legend="Scripts" empty={!scriptConnect && !scriptDisconnect}>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="After a client connected"
          placeholder="/config/scripts/connect.sh"
          {...field('scriptConnect')}
          hint="The file has to exist in /config/scripts."
        />
        <TextField
          label="After a client disconnected"
          placeholder="/config/scripts/disconnect.sh"
          {...field('scriptDisconnect')}
          hint="The file has to exist in /config/scripts."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}
