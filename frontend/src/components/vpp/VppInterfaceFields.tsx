import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useVpp } from '../../hooks/useVpp'
import { childEntries } from '../../lib/configTree'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { interfaceAddressError } from '../../lib/interfaceConfigForm'
import { interfacePath } from '../../lib/interfaceParse'
import {
  blankVlan,
  GRE_KINDS,
  memberError,
  tunnelEndErrors,
  VPP_BOND_MODES,
  VPP_HASH_POLICIES,
  type VppBond,
  type VppBridge,
  type VppCrossConnect,
  type VppGre,
  type VppTunnel,
  type VppVlan,
  type VppVxlan,
} from '../../lib/vppInterfaceForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import type { TypeFieldsProps } from '../interfaces/InterfaceForm'
import ListField from '../ListField'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const OTHERWISE_FREE = 'Each can only be in one of them, and not have NAT, ACLs or IPFIX.'

export function VppBondFields({ isNew, values, update, submitted }: TypeFieldsProps<VppBond>) {
  const { cards } = useVpp()
  return (
    <>
      <ListField
        label="Members"
        required={isNew}
        placeholder="eth1"
        suggestions={cards}
        value={values.members}
        onChange={(members) => update({ members })}
        check={(name) => memberError('bond', name, cards)}
        error={submitted && isNew && values.members.length === 0 && 'Add at least one member.'}
        hint={`Cards of VPP that work together as one link. ${OTHERWISE_FREE}`}
      />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Mode"
          options={VPP_BOND_MODES}
          empty="Default (802.3ad)"
          value={values.mode}
          onChange={(mode) => update({ mode })}
          hint="802.3ad (LACP) needs a switch that supports it. active-backup works with any switch."
        />
        <SelectField
          label="Hash policy"
          options={VPP_HASH_POLICIES}
          empty="Default (layer2)"
          value={values.hashPolicy}
          onChange={(hashPolicy) => update({ hashPolicy })}
          hint="What decides which member a connection uses. Only for 802.3ad and xor-hash."
        />
      </SimpleGrid>
    </>
  )
}

export function VppBridgeFields({ values, update, submitted }: TypeFieldsProps<VppBridge>) {
  const { cards, names, trees } = useVpp()
  const { members } = values
  const hasBvi = members.some(({ bvi }) => bvi)
  const greKinds = Object.fromEntries(
    childEntries((trees.interfaces as Record<string, unknown> | undefined)?.vpp, 'gre').map(([name, gre]) => [
      name,
      (gre as Record<string, unknown>)['tunnel-type'],
    ]),
  )

  function nameError(name: string) {
    if (!name) return submitted && 'Enter an interface.'
    if (members.filter((other) => other.name.trim() === name).length > 1) return 'Already in the list. Enter another one.'
    if (name in greKinds && greKinds[name] !== 'teb') return `Choose “${GRE_KINDS.teb}” as the kind of ${name} first.`
    return memberError('bridge', name, cards)
  }

  return (
    <EntriesField
      legend="Members"
      entryName="member"
      entries={members}
      onChange={(members) => update({ members })}
      blank={() => ({ name: '', bvi: false })}
    >
      {(member, change, isNew) => (
        <Stack gap="xs">
          <SuggestField
            label="Interface"
            required={isNew}
            locked={!isNew}
            placeholder="eth1"
            suggestions={names.filter((name) => !memberError('bridge', name, cards))}
            value={member.name}
            onChange={(name) => change({ name })}
            error={isNew && nameError(member.name.trim())}
            hint={isNew ? `A card, bond, GRE, VXLAN or loopback of VPP. ${OTHERWISE_FREE}` : undefined}
          />
          {(member.name.trim().startsWith('vpplo') || member.bvi) && (
            <CheckField
              label="The router's own interface in the bridge (BVI)"
              value={member.bvi}
              onChange={(bvi) => change({ bvi })}
              error={
                hasBvi && member.bvi && members.filter(({ bvi }) => bvi).length > 1
                  ? 'Only one member can be this.'
                  : undefined
              }
              hint="The devices in the bridge reach the router through the addresses of this loopback interface."
            />
          )}
        </Stack>
      )}
    </EntriesField>
  )
}

export function VppCrossConnectFields({ values, update, submitted }: TypeFieldsProps<VppCrossConnect>) {
  const { cards, names } = useVpp()
  const { members } = values
  return (
    <ListField
      label="The two interfaces"
      required
      placeholder="eth1"
      suggestions={names.filter((name) => !memberError('cross-connect', name, cards))}
      value={members}
      onChange={(members) => update({ members })}
      check={(name) => memberError('cross-connect', name, cards)}
      error={(members.length > 2 || (submitted && members.length < 2)) && 'Enter exactly two.'}
      hint={`Everything that comes in on one goes out on the other, unchanged. ${OTHERWISE_FREE}`}
    />
  )
}

/** The two ends of a tunnel. */
export function VppTunnelFields({ values, update, submitted }: TypeFieldsProps<VppTunnel>) {
  const { names } = useVpp()
  const live = useInterfaces().data ?? []
  const errors = tunnelEndErrors(values, submitted)
  const addresses = live
    .filter(({ name }) => names.includes(name) && !name.startsWith('vpp'))
    .flatMap((iface) => iface.addresses)
    .filter(({ scope }) => scope === 'global')
    .map(({ address }) => address)

  return (
    <>
      <Alert color="yellow" py="xs">
        Nothing in it is encrypted.
      </Alert>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SuggestField
          label="Local address"
          required
          placeholder="192.0.2.1"
          suggestions={[...new Set(addresses)]}
          value={values.source}
          onChange={(source) => update({ source })}
          error={errors.source}
          hint="An address that a card of VPP or one of its VLANs has already."
        />
        <TextField
          label="Remote address"
          required
          placeholder="198.51.100.1"
          value={values.remote}
          onChange={(remote) => update({ remote })}
          error={errors.remote}
          hint="Where this router reaches the other side, not its address in the tunnel."
        />
      </SimpleGrid>
    </>
  )
}

export function VppGreFields(props: TypeFieldsProps<VppGre>) {
  const { name, values, update } = props
  return (
    <>
      <VppTunnelFields {...props} />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="What it carries"
          options={Object.keys(GRE_KINDS)}
          labels={GRE_KINDS}
          empty="Default (IP packets)"
          value={values.kind}
          onChange={(kind) => update({ kind })}
          hint="The same on both sides. Only the one for Ethernet can be a member of a bridge."
        />
        <SecretField
          label="Key"
          readable
          inputMode="numeric"
          placeholder="none"
          value={values.key}
          onChange={(key) => update({ key })}
          isSet={values.isSet.key}
          path={[...interfacePath('vpp gre', name), 'key']}
          error={numberError(values.key ?? '', 0, 4_294_967_295)}
          hint="Tells several tunnels between the same two ends apart, and has to be the same on both sides. It protects nothing."
        />
      </SimpleGrid>
    </>
  )
}

export function VppVxlanFields(props: TypeFieldsProps<VppVxlan>) {
  const { values, update, submitted } = props
  return (
    <>
      <VppTunnelFields {...props} />
      <TextField
        label="Network number (VNI)"
        required
        inputMode="numeric"
        placeholder="100"
        value={values.vni}
        onChange={(vni) => update({ vni })}
        error={(submitted && !values.vni.trim() && 'Enter a number.') || numberError(values.vni, 0, 16777214)}
        hint="Tells the networks between the same routers apart. The same on both sides."
      />
    </>
  )
}

interface VppVlansProps {
  name: string
  values: { vlans: VppVlan[]; mtu: string }
  update: (changed: { vlans: VppVlan[] }) => void
  submitted: boolean
}

/** The VLANs of a bond or loopback interface. */
export function VppVlans({ name, values, update, submitted }: VppVlansProps) {
  const { vlans } = values

  function idError(id: string) {
    if (!id) return submitted && 'Enter a number.'
    if (vlans.filter((other) => other.id.trim() === id).length > 1) return 'Already in the list. Enter another one.'
    return numberError(id, 0, 4094)
  }

  return (
    <EntriesField
      legend="VLANs"
      entryName="VLAN"
      entries={vlans}
      onChange={(vlans) => update({ vlans })}
      blank={blankVlan}
    >
      {(vlan, change, isNew) => (
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="VLAN ID"
              required={isNew}
              locked={!isNew}
              inputMode="numeric"
              placeholder="10"
              value={vlan.id}
              onChange={(id) => change({ id })}
              error={isNew && idError(vlan.id.trim())}
              hint={isNew ? `10 becomes the interface ${name}.10.` : undefined}
            />
            <TextField
              label="Description"
              value={vlan.description}
              onChange={(description) => change({ description })}
              error={descriptionError(vlan.description)}
            />
            <ListField
              label="Addresses"
              placeholder="192.0.2.1/24"
              suggestions={['dhcp', 'dhcpv6']}
              value={vlan.addresses}
              onChange={(addresses) => change({ addresses })}
              check={interfaceAddressError}
            />
            <TextField
              label="MTU"
              inputMode="numeric"
              placeholder="1500"
              value={vlan.mtu}
              onChange={(mtu) => change({ mtu })}
              error={
                numberError(vlan.mtu, 68, 16000) ??
                (Number(vlan.mtu) > Number(values.mtu || Infinity) ? `At most ${values.mtu}, as ${name}.` : undefined)
              }
            />
          </SimpleGrid>
          <CheckField label="Disabled" value={vlan.disabled} onChange={(disabled) => change({ disabled })} />
        </Stack>
      )}
    </EntriesField>
  )
}
