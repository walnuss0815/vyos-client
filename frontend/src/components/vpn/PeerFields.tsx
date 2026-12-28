import { Anchor, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import type { PeerChoices } from '../../hooks/useIpsecPeers'
import { usePkiNames } from '../../hooks/usePkiNames'
import { descriptionError, ipAddressError, numberError } from '../../lib/fieldChecks'
import type { IkeGroup } from '../../lib/vpnCryptoForm'
import { fieldOf, missingError, type FormState } from '../../lib/formFields'
import { anyPrefixError, peerAddressError } from '../../lib/vpnFields'
import { blankTunnel, peerPath, type Peer, type PeerTunnel, type RsaValues } from '../../lib/vpnPeerForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import { EspGroupField, IkeGroupField } from './CryptoGroupFields'
import LocalAddressField from './LocalAddressField'
import X509Fields from './X509Fields'

type PeerFieldsProps = FormState<Peer> & PeerChoices

const usesVti = (peer: Peer) =>
  [peer.vtiInterface, peer.vtiEspGroup, ...peer.vtiLocalPrefixes, ...peer.vtiRemotePrefixes].some(Boolean)

/** The error for options that VyOS only accepts with IKEv2. */
function ikev2Error({ ikeGroup }: Peer, groups: IkeGroup[]) {
  const group = groups.find(({ name }) => name === ikeGroup)
  return group && group.keyExchange !== 'ikev2' && `Needs ikev2 as the IKE version of group ${group.name}.`
}

export function PeerConnectionFields({ ikeGroups, espGroups, ...form }: PeerFieldsProps) {
  const { values, submitted } = form
  const field = fieldOf(form)

  function espGroupError() {
    if (!submitted || values.espGroup) return
    const isMissing = values.tunnels.some((tunnel) => !tunnel.espGroup) || (usesVti(values) && !values.vtiEspGroup)
    if (isMissing || values.tunnels.length === 0) return 'Choose a group, or one for each tunnel.'
  }

  return (
    <Fieldset legend="Connection">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <ListField
          label="Remote addresses"
          placeholder="any"
          {...field('remoteAddresses')}
          check={peerAddressError}
          hint="Addresses or host names of the other side. Without one, it can connect from anywhere."
        />
        <LocalAddressField
          {...field('localAddress')}
          submitted={submitted}
          hasDhcpInterface={values.isSet.dhcpInterface}
        />
        <IkeGroupField
          groups={ikeGroups}
          {...field('ikeGroup')}
          error={submitted && !values.ikeGroup && 'Choose a group.'}
        />
        <EspGroupField groups={espGroups} {...field('espGroup')} error={espGroupError()} />
      </SimpleGrid>
    </Fieldset>
  )
}

export function PeerAuthenticationFields(form: FormState<Peer>) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const { authMode, name } = values

  return (
    <Fieldset legend="Authentication">
      <Stack gap="xs">
        <SelectField
          label="Method"
          required
          options={['pre-shared-secret', 'rsa', 'x509']}
          empty="Choose a method"
          {...field('authMode')}
          error={submitted && !authMode && 'Choose a method.'}
          hint="The pre-shared secret isn't part of the peer: add it under IPsec Crypto Groups, with the IDs or addresses of both sides."
        />
        {authMode === 'x509' && (
          <X509Fields
            {...field('x509')}
            path={peerPath(name.trim(), 'authentication', 'x509')}
            submitted={submitted}
            caRequired
            caHint="Those that signed the certificate of the other side. Add them under PKI."
          />
        )}
        {authMode === 'rsa' && (
          <RsaFields
            {...field('rsa')}
            path={peerPath(name.trim(), 'authentication', 'rsa')}
            submitted={submitted}
          />
        )}
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Local ID"
            placeholder="the local address"
            {...field('localId')}
            hint="How this router introduces itself. The other side has to expect the same."
          />
          <TextField
            label="Remote ID"
            placeholder="any"
            {...field('remoteId')}
            hint="How the other side has to introduce itself."
          />
        </SimpleGrid>
        {(authMode === 'x509' || values.useX509Id) && (
          <CheckField label="Use the name in the certificate as the ID" {...field('useX509Id')} />
        )}
      </Stack>
    </Fieldset>
  )
}

interface RsaFieldsProps {
  value: RsaValues
  onChange: (value: RsaValues) => void
  path: string[]
  submitted: boolean
}

function RsaFields({ value, onChange, path, submitted }: RsaFieldsProps) {
  const { privateKeys, publicKeys } = usePkiNames()

  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <SelectField
        label="Local key"
        required
        options={privateKeys}
        empty={privateKeys.length > 0 ? 'Choose a key pair' : 'No key pair yet'}
        value={value.localKey}
        onChange={(localKey) => onChange({ ...value, localKey })}
        error={submitted && !value.localKey && 'Choose a key pair. Add one under PKI first if there is none.'}
        hint="A key pair from PKI with the private key of this router."
      />
      <SelectField
        label="Remote key"
        required
        options={publicKeys}
        empty={publicKeys.length > 0 ? 'Choose a key pair' : 'No key pair yet'}
        value={value.remoteKey}
        onChange={(remoteKey) => onChange({ ...value, remoteKey })}
        error={submitted && !value.remoteKey && 'Choose a key pair. Add one under PKI first if there is none.'}
        hint="A key pair from PKI with the public key of the other side."
      />
      <SecretField
        label="Passphrase of the local key"
        placeholder="none"
        value={value.passphrase}
        onChange={(passphrase) => onChange({ ...value, passphrase })}
        isSet={value.isSet.passphrase}
        path={[...path, 'passphrase']}
        hint="Only if the private key is protected with one."
      />
    </SimpleGrid>
  )
}

const nextTunnel = (tunnels: PeerTunnel[]) =>
  String(tunnels.reduce((max, tunnel) => Math.max(max, Number(tunnel.number) || 0), 0) + 1)

export function PeerTunnelsField({ espGroups, ...form }: PeerFieldsProps) {
  const { values, update, submitted } = form
  const { tunnels } = values

  function tunnelNumberError(input: string) {
    const number = input.trim()
    if (!/^\d+$/.test(number)) return 'Enter a number.'
    if (tunnels.filter((tunnel) => tunnel.number.trim() === number).length > 1) return 'Already in the list.'
  }

  /** In the transport mode, only the routers themselves use the tunnel. */
  function transportError(tunnel: PeerTunnel, prefixes: string[]) {
    const group = espGroups.find(({ name }) => name === (tunnel.espGroup || values.espGroup))
    if (group?.mode === 'transport' && prefixes.length > 0) {
      return `Not possible with ESP group ${group.name}, which uses the transport mode.`
    }
  }

  return (
    <EntriesField
      legend="Tunnels"
      entryName="tunnel"
      entries={tunnels}
      onChange={(tunnels) => update('tunnels', tunnels)}
      blank={() => blankTunnel(nextTunnel(tunnels))}
      error={submitted && tunnels.length === 0 && !usesVti(values) && 'Add at least one tunnel or a VTI interface.'}
    >
      {(tunnel, change, isNew) => {
        const field = <K extends keyof PeerTunnel>(key: K) => ({
          value: tunnel[key],
          onChange: (value: PeerTunnel[K]) => change({ [key]: value } as Partial<PeerTunnel>),
        })
        return (
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Number"
                inputMode="numeric"
                required={isNew}
                disabled={!isNew}
                {...field('number')}
                error={isNew && tunnelNumberError(tunnel.number)}
              />
              <EspGroupField label="Other ESP group" groups={espGroups} empty="That of the peer" {...field('espGroup')} />
              <ListField
                label="Local networks"
                placeholder="192.168.1.0/24"
                {...field('localPrefixes')}
                check={anyPrefixError}
                error={transportError(tunnel, tunnel.localPrefixes)}
                hint="The networks behind this router that the other side can reach. Without one, only the router itself."
              />
              <ListField
                label="Remote networks"
                placeholder="10.0.0.0/24"
                {...field('remotePrefixes')}
                check={anyPrefixError}
                error={transportError(tunnel, tunnel.remotePrefixes)}
                hint="The networks behind the other side."
              />
              <SuggestField
                label="Protocol"
                placeholder="all"
                suggestions={['all', 'tcp', 'udp', 'icmp', 'gre', 'esp', 'ospf']}
                {...field('protocol')}
                hint="Only this protocol uses the tunnel."
              />
              <TextField
                label="Priority"
                inputMode="numeric"
                placeholder="automatic"
                {...field('priority')}
                error={numberError(tunnel.priority, 1, 100)}
                hint="If several tunnels match, the lowest number is used."
              />
              <TextField
                label="Local port"
                inputMode="numeric"
                placeholder="all"
                {...field('localPort')}
                error={numberError(tunnel.localPort, 1, 65535)}
              />
              <TextField
                label="Remote port"
                inputMode="numeric"
                placeholder="all"
                {...field('remotePort')}
                error={numberError(tunnel.remotePort, 1, 65535)}
              />
            </SimpleGrid>
            <CheckField label="Disabled" {...field('disabled')} />
          </Stack>
        )
      }}
    </EntriesField>
  )
}

export function PeerVtiFields({ espGroups, ...form }: PeerFieldsProps) {
  const field = fieldOf(form)
  const { values, submitted } = form
  const interfaces = useInterfaceNames()
  const vtiInterface = values.vtiInterface.trim()

  function interfaceError() {
    if (submitted && usesVti(values) && !vtiInterface) return 'Enter an interface, or clear the rest.'
    // Empty if the interfaces can't be loaded.
    if (interfaces.length > 0) return missingError(vtiInterface, interfaces, 'interface')
  }

  return (
    <OptionalFieldset legend="VTI interface" empty={!usesVti(values)}>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SuggestField
          label="Interface"
          placeholder="vti0"
          suggestions={interfaces.filter((name) => name.startsWith('vti'))}
          {...field('vtiInterface')}
          error={interfaceError()}
          hint="The tunnel gets an interface of its own, and routes decide what goes through it."
        />
        <EspGroupField label="Other ESP group" groups={espGroups} empty="That of the peer" {...field('vtiEspGroup')} />
        <ListField
          label="Local networks"
          placeholder="all"
          {...field('vtiLocalPrefixes')}
          check={anyPrefixError}
        />
        <ListField
          label="Remote networks"
          placeholder="all"
          {...field('vtiRemotePrefixes')}
          check={anyPrefixError}
        />
      </SimpleGrid>
      <Text size="xs" c="dimmed" mt="xs">
        Add the interface first and give it its addresses under{' '}
        <Anchor component={Link} to="/interfaces/more/vti" inherit>
          Interfaces › More › VTI
        </Anchor>
        .
      </Text>
    </OptionalFieldset>
  )
}

/** Everything that the drawer to add a peer doesn't have. */
export function PeerOptionFields({ ikeGroups, ppks, ...form }: PeerFieldsProps) {
  const { values } = form
  const field = fieldOf(form)
  const { ppkId, ppkRequired, childless, reauth } = values
  const needsIkev2 = ikev2Error(values, ikeGroups)

  return (
    <>
      <OptionalFieldset legend="Post-quantum key" empty={!ppkId && !ppkRequired}>
        <Stack gap="xs">
          <SuggestField
            label="Key ID"
            placeholder="none"
            suggestions={[...new Set(ppks.flatMap((key) => key.ids))]}
            {...field('ppkId')}
            error={(ppkId || ppkRequired) && needsIkev2}
            hint="One of the IDs of a post-quantum key from IPsec Crypto Groups. Older versions of VyOS don't have this option."
          />
          <CheckField
            label="Required"
            {...field('ppkRequired')}
            hint="Without the key on the other side, there is no connection."
          />
        </Stack>
      </OptionalFieldset>
      <Fieldset legend="Options">
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Who connects"
              options={['initiate', 'trap', 'none']}
              empty="Default (initiate)"
              {...field('connectionType')}
              hint="initiate connects at once, trap when there is traffic for the tunnel, and none waits for the other side."
            />
            <TextField
              label="Replay window (packets)"
              inputMode="numeric"
              placeholder="32"
              {...field('replayWindow')}
              error={numberError(values.replayWindow, 0, 2040)}
              hint="How far packets can arrive out of order. 0 switches the protection against repeated packets off."
            />
            <SelectField
              label="Check the identity again"
              options={['yes', 'no', 'inherit']}
              empty="Default (no)"
              {...field('reauth')}
              error={reauth === 'yes' && needsIkev2}
              hint="With each new key, which interrupts the tunnel for a moment. inherit takes the setting of the IKE group."
            />
            <SelectField
              label="Childless IKE"
              options={['allow', 'prefer', 'force', 'never']}
              empty="Not set"
              {...field('childless')}
              error={childless && needsIkev2}
              hint="Connects first and sets up the tunnels afterwards. Recommended with a post-quantum key. Older versions of VyOS don't have this option."
            />
          </SimpleGrid>
          <ListField
            label="Virtual addresses"
            placeholder="none"
            {...field('virtualAddresses')}
            check={ipAddressError}
            hint="Addresses that this router asks the other side for."
          />
          <CheckField
            label="Always use UDP"
            {...field('forceUdp')}
            hint="For networks on the way that block ESP packets."
          />
        </Stack>
      </Fieldset>
    </>
  )
}

export function PeerGeneralFields(form: FormState<Peer>) {
  const field = fieldOf(form)
  return (
    <>
      <TextField
        label="Description"
        {...field('description')}
        error={descriptionError(form.values.description)}
      />
      <CheckField label="Disabled" {...field('disabled')} />
    </>
  )
}
