import { Alert, Anchor, Radio, SimpleGrid, Stack } from '@mantine/core'
import { Link } from 'react-router-dom'
import {
  dmvpnTunnelPath,
  dmvpnTunnelToOps,
  newDmvpnTunnel,
  roleValues,
  tunnelInterfaceProblems,
  type DmvpnRole,
  type DmvpnTunnel,
} from '../../lib/dmvpnForm'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, updateAll, type FormState } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import type { TunnelValues } from '../../lib/tunnelForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryDrawer from '../EntryDrawer'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const ROLES: Record<DmvpnRole, { label: string; use: string }> = {
  hub: {
    label: 'Hub',
    use: 'The center. It has a public address that never changes, and all other routers sign in to it.',
  },
  spoke: {
    label: 'Spoke',
    use: 'One of the other routers. It only knows the hub, which tells it how to reach the other spokes. Its own public address can change.',
  },
}

interface DmvpnTunnelFormProps {
  /** undefined = adding a new one. */
  tunnel?: DmvpnTunnel
  tunnels: Queued<DmvpnTunnel>[]
  /** The tunnel interfaces that will exist after the commit. */
  interfaces: (TunnelValues & { name: string })[]
  onClose: () => void
}

export default function DmvpnTunnelForm({ tunnel, tunnels, interfaces, onClose }: DmvpnTunnelFormProps) {
  const free = interfaces.filter(({ name, kind, remote }) => {
    return kind === 'gre' && !remote && !tunnels.some((other) => other.name === name)
  })

  return (
    <EntryDrawer
      noun="tunnel"
      area="DMVPN"
      nameLabel="Tunnel interface"
      namePlaceholder="tun0"
      nameSuggestions={free.map(({ name }) => name)}
      checkName={(name) => (/^tun\d+$/.test(name) ? undefined : 'Use the name of a tunnel interface, like tun0.')}
      entry={tunnel}
      blank={newDmvpnTunnel()}
      rows={tunnels}
      toOps={dmvpnTunnelToOps}
      onClose={onClose}
    >
      {(form) => (
        <>
          <InterfaceNotice name={form.values.name.trim()} interfaces={interfaces} />
          <RoleFields {...form} />
          {tunnel && form.values.role !== tunnel.role && (
            <Alert color="yellow" py="xs">
              This also removes what only a {tunnel.role} has{tunnel.role === 'spoke' && ', such as its hubs'}.
            </Alert>
          )}
          {form.values.role === 'spoke' && <HubsField {...form} />}
          <NetworkFields {...form} />
          <OptionFields {...form} />
        </>
      )}
    </EntryDrawer>
  )
}

/** What the interface below still needs. */
function InterfaceNotice({ name, interfaces }: { name: string; interfaces: DmvpnTunnelFormProps['interfaces'] }) {
  const problems = tunnelInterfaceProblems(interfaces.find((iface) => iface.name === name))
  if (name && problems.length === 0) return null
  const link = (
    <Anchor component={Link} to="/interfaces/tunnels" inherit>
      Interfaces › Tunnels
    </Anchor>
  )

  return (
    <Alert color={name ? 'yellow' : 'gray'} py="xs">
      {name && (
        <>
          <strong>{name}:</strong> {problems.join(' ')}{' '}
        </>
      )}
      DMVPN needs a tunnel interface of the kind GRE, without a remote address and with an address like 10.99.0.1/32.
      All routers need the same key there. Add it under {link}, also before you commit this.
    </Alert>
  )
}

function RoleFields(form: FormState<DmvpnTunnel>) {
  return (
    <Radio.Group
      size="xs"
      label="This router is a"
      required
      value={form.values.role}
      onChange={(role) => updateAll(form.update)(roleValues(role as DmvpnRole))}
    >
      <Stack gap="xs" my={4}>
        {Object.entries(ROLES).map(([role, { label, use }]) => (
          <Radio key={role} size="xs" value={role} label={label} description={use} />
        ))}
      </Stack>
    </Radio.Group>
  )
}

function HubsField({ values, update, submitted }: FormState<DmvpnTunnel>) {
  const { hubs } = values

  function addressError(address: string) {
    if (!address) return submitted && 'Enter the address of the hub in the tunnel.'
    if (hubs.filter((hub) => hub.address.trim() === address).length > 1) return 'Already in the list. Enter another one.'
    return address === 'dynamic' ? undefined : ipAddressError(address, 'IPv4')
  }

  function publicError(address: string) {
    const uses = hubs.flatMap((hub) => hub.publicAddresses).filter((other) => other === address)
    return uses.length > 1 ? 'VyOS accepts it for only one hub.' : ipAddressError(address, 'IPv4')
  }

  function publicListError(hub: DmvpnTunnel['hubs'][number]) {
    if (submitted && hub.publicAddresses.length === 0) return 'Enter the public address of the hub.'
    if (hub.publicAddresses.length > 1 && hub.address.trim() !== 'dynamic') {
      return 'Several are only possible with dynamic. Otherwise, add another hub.'
    }
  }

  return (
    <EntriesField
      legend="Hubs"
      entryName="hub"
      entries={hubs}
      onChange={(hubs) => update('hubs', hubs)}
      blank={() => ({ address: '', publicAddresses: [] })}
      error={submitted && hubs.length === 0 && 'A spoke needs at least one hub.'}
    >
      {/* All options of a hub are here, so its address can change without losing any. */}
      {(hub, change) => (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="Address in the tunnel"
            required
            placeholder="10.99.0.1"
            suggestions={['dynamic']}
            value={hub.address}
            onChange={(address) => change({ address })}
            error={addressError(hub.address.trim())}
            hint="Without the /32. With dynamic, the router asks the hub for it."
          />
          <ListField
            label="Public address"
            required
            placeholder="203.0.113.1"
            value={hub.publicAddresses}
            onChange={(publicAddresses) => change({ publicAddresses })}
            check={publicError}
            error={publicListError(hub)}
            hint="Where this router reaches the hub over the internet."
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}

function NetworkFields(form: FormState<DmvpnTunnel>) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const isHub = values.role === 'hub'
  const password = values.password?.trim() ?? ''

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Network ID"
          required
          inputMode="numeric"
          {...field('networkId')}
          error={
            (submitted && !values.networkId.trim() && 'Enter a number.') || numberError(values.networkId, 1, 4294967295)
          }
          hint="Tells several DMVPN networks on this router apart. Tunnels of the same network have the same number."
        />
        <SecretField
          label="Password"
          placeholder="none"
          {...field('password')}
          isSet={values.isSet.password}
          path={dmvpnTunnelPath(values.name.trim(), 'authentication')}
          error={password !== '' && !/^\S{1,8}$/.test(password) && 'At most 8 characters, without spaces.'}
          hint="The same on all routers. It is sent in clear text, so it only prevents mistakes. For security, add an IPsec profile."
        />
      </SimpleGrid>
      <ListField
        label="Send multicast to"
        placeholder="nobody"
        suggestions={isHub ? ['dynamic'] : values.hubs.flatMap((hub) => hub.publicAddresses)}
        {...field('multicast')}
        check={(address) => (address === 'dynamic' ? undefined : ipAddressError(address, 'IPv4'))}
        hint={`For routing protocols such as OSPF. ${
          isHub ? 'With dynamic, all spokes get it.' : 'Enter the public address of the hub.'
        } The tunnel interface also needs its multicast option for it.`}
      />
      {(isHub || values.redirect) && (
        <CheckField
          label="Show spokes the direct way to each other"
          {...field('redirect')}
          hint="Otherwise, all traffic between spokes goes through the hub. The spokes need their option for it too."
        />
      )}
      {(!isHub || values.shortcut) && (
        <CheckField
          label="Connect to other spokes directly"
          {...field('shortcut')}
          hint="Only works if the hub shows the way. Otherwise, all traffic between spokes goes through it."
        />
      )}
      {(!isHub || values.noUnique) && (
        <CheckField
          label="The public address of this router can change"
          {...field('noUnique')}
          hint="Lets it sign in again with a new address, instead of being rejected until its old entry is gone."
        />
      )}
    </>
  )
}

function OptionFields(form: FormState<DmvpnTunnel>) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const { holdTime, mtu, mappings } = values

  function addressError(address: string) {
    if (!address) return submitted && 'Enter an address.'
    if (mappings.filter((other) => other.address.trim() === address).length > 1) return 'Already in the list. Enter another one.'
    return ipAddressError(address, 'IPv4')
  }

  return (
    <OptionalFieldset legend="Other options" empty={!holdTime && !mtu && mappings.length === 0}>
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Hold time (seconds)"
            inputMode="numeric"
            placeholder="7200"
            {...field('holdTime')}
            error={numberError(holdTime, 1, 65000)}
            hint="How long others keep the address of this router without hearing from it. It signs in again after a third of it. A lower value finds failures earlier."
          />
          <TextField
            label="MTU to announce"
            inputMode="numeric"
            placeholder="none"
            {...field('mtu')}
            error={numberError(mtu, 576, 1500)}
            hint="Tells others the largest packet for this tunnel. Doesn't change the interface itself."
          />
        </SimpleGrid>
        <EntriesField
          legend="Fixed addresses of other routers"
          entryName="router"
          entries={mappings}
          onChange={(mappings) => form.update('mappings', mappings)}
          blank={() => ({ address: '', publicAddress: '' })}
        >
          {(mapping, change, isNew) => (
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Address in the tunnel"
                required={isNew}
                locked={!isNew}
                placeholder="10.99.0.7"
                value={mapping.address}
                onChange={(address) => change({ address })}
                error={isNew && addressError(mapping.address.trim())}
                hint="For routers that don't sign in themselves."
              />
              <SuggestField
                label="Public address"
                required
                placeholder="203.0.113.7"
                suggestions={['local']}
                value={mapping.publicAddress}
                onChange={(publicAddress) => change({ publicAddress })}
                error={
                  (submitted && !mapping.publicAddress.trim() && 'Enter an address.') ||
                  (mapping.publicAddress.trim() !== 'local' && ipAddressError(mapping.publicAddress, 'IPv4'))
                }
                hint="local stands for this router itself."
              />
            </SimpleGrid>
          )}
        </EntriesField>
      </Stack>
    </OptionalFieldset>
  )
}
