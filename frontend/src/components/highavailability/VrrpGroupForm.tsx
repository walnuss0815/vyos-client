import { SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { useOps } from '../../hooks/useOps'
import { descriptionError, hostAddressError, ipAddressError, newNameError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  accessLoss,
  accessLostByEdit,
  blankVrrpGroup,
  TUNNEL_NOTE,
  vrrpGroupPath,
  vrrpGroupToOps,
  type VrrpAddress,
  type VrrpGroup,
  type VrrpGroupValues,
  type VrrpSyncGroup,
} from '../../lib/haVrrpForm'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import Fieldset from '../Fieldset'
import FormDrawer from '../FormDrawer'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import VrrpGarpFields from './VrrpGarpFields'
import VrrpScriptFields from './VrrpScriptFields'

interface VrrpGroupFormProps {
  /** undefined = adding a new group. */
  group?: Queued<VrrpGroup>
  groups: Queued<VrrpGroup>[]
  syncGroups: Queued<VrrpSyncGroup>[]
  /** VyOS doesn't check the groups while high availability is off. */
  unchecked: boolean
  /** Of the address bar, to see whether the group carries the address of this app. */
  host: string
  onClose: () => void
}

const isIpv6 = (address: string) => address.includes(':')

/** The drawer to add or edit a VRRP group. */
export default function VrrpGroupForm({ group, groups, syncGroups, unchecked, host, onClose }: VrrpGroupFormProps) {
  const [nameInput, setNameInput] = useState(group?.name ?? '')
  const [initial] = useState<VrrpGroupValues>(group ?? blankVrrpGroup())
  const [values, setValues] = useState(initial)
  const interfaceNames = useInterfaceNames()

  const name = nameInput.trim()
  const { ops, hasField } = useOps(
    () => vrrpGroupToOps(name, group, values),
    (clean) => setValues((v) => clean(v, group)),
  )
  const { addresses, authType, password } = values
  const addressFamily = addresses[0]?.address.trim() ? isIpv6(addresses[0].address) : undefined
  const willHavePassword = password === undefined ? !!group?.hasPassword : !!password?.trim()
  const lost = group && group.queued !== 'new' ? accessLostByEdit(group, values, host) : 'no'
  const loss = accessLoss([[name, lost]])
  const syncGroup = syncGroups.find((other) => other.queued !== 'deleted' && other.members.includes(name))

  function update(changed: Partial<VrrpGroupValues>) {
    setValues((v) => ({ ...v, ...changed }))
  }

  const field = fieldOf<VrrpGroupValues>({ values, update: (key, value) => update({ [key]: value }), hasField })

  function vridError() {
    const other = groups.find(
      (other) =>
        other.queued !== 'deleted' &&
        other.name !== group?.name &&
        other.vrid === values.vrid.trim() &&
        other.interface === values.interface.trim() &&
        other.addresses.some(({ address }) => isIpv6(address) === addressFamily),
    )
    if (values.vrid.trim() && other) return `Already used by ${other.name} on this interface.`
    return numberError(values.vrid, 1, 255)
  }

  function addressesError(submitted: boolean) {
    if (submitted && !unchecked && addresses.length === 0) return 'Add at least one address.'
    if (addresses.some(({ address }) => address.trim() && isIpv6(address) !== addressFamily)) {
      return "IPv4 and IPv6 can't be mixed. Add a group for each, or put the others into the excluded addresses."
    }
  }

  function sameFamilyError(address: string) {
    if (ipAddressError(address)) return ipAddressError(address)
    if (address.trim() && addressFamily !== undefined && isIpv6(address) !== addressFamily) {
      return `Enter an ${addressFamily ? 'IPv6' : 'IPv4'} address, like the virtual one.`
    }
  }

  function passwordError(submitted: boolean) {
    if (submitted && authType && !willHavePassword) return 'Enter a password, or choose no authentication.'
    if ((password ?? '').trim().length > 8) return 'Enter at most 8 characters.'
  }

  function addressFields(key: 'addresses' | 'excludedAddresses', submitted: boolean) {
    return (entry: VrrpAddress, change: (values: Partial<VrrpAddress>) => void, isNew: boolean) => {
      const address = entry.address.trim()
      const listedTwice = values[key].filter((other) => other.address.trim() === address).length > 1
      return (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Address"
            required={isNew}
            locked={!isNew}
            placeholder="192.0.2.254/24"
            value={entry.address}
            onChange={(address) => change({ address })}
            error={
              isNew &&
              ((submitted && !address && 'Enter an address.') ||
                (address && listedTwice && 'Already in the list. Enter another one.') ||
                hostAddressError(address))
            }
          />
          <InterfaceField
            label="Other interface"
            placeholder="that of the group"
            value={entry.interface}
            onChange={(value) => change({ interface: value })}
          />
        </SimpleGrid>
      )
    }
  }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: group ? 'changed' : 'new',
      text: `VRRP group ${name}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={group ? `Edit VRRP group ${name}` : 'Add VRRP group'}
      dirty={group ? ops.length > 0 : name !== '' || values !== initial}
      danger={!!loss}
      warning={loss || (lost === 'tunnel' && TUNNEL_NOTE)}
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!group}
            data-autofocus={group ? undefined : true}
            locked={!!group}
            value={nameInput}
            onChange={setNameInput}
            error={!group && (submitted || name) && newNameError(name, groups)}
          />
          <TextField
            label="Description"
            data-autofocus={group ? true : undefined}
            {...field('description')}
            error={descriptionError(values.description)}
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <InterfaceField
              label="Interface"
              required
              placeholder="eth1"
              {...field('interface')}
              error={submitted && !unchecked && !values.interface.trim() && 'Enter an interface.'}
            />
            <TextField
              label="Virtual router ID"
              required
              inputMode="numeric"
              placeholder="1 to 255"
              {...field('vrid')}
              error={(submitted && !unchecked && !values.vrid.trim() && 'Enter a number.') || vridError()}
              hint="Has to be the same on all routers of the group, and unique in the network."
            />
            <TextField
              label="Priority"
              inputMode="numeric"
              placeholder="100"
              {...field('priority')}
              error={numberError(values.priority, 1, 255)}
              hint="The router with the highest priority is the master, which has the virtual addresses."
            />
            <TextField
              label="Advertise interval (seconds)"
              inputMode="numeric"
              placeholder="1"
              {...field('advertiseInterval')}
              error={numberError(values.advertiseInterval, 1, 255)}
              hint="How often the master tells the others that it is there. Has to be the same on all routers of the group."
            />
          </SimpleGrid>
          <CheckField label="Disabled" {...field('disabled')} />

          <EntriesField
            legend="Virtual addresses"
            entryName="virtual address"
            entries={addresses}
            onChange={(addresses) => update({ addresses })}
            blank={() => ({ address: '', interface: '' })}
            error={addressesError(submitted)}
          >
            {addressFields('addresses', submitted)}
          </EntriesField>
          <EntriesField
            legend="Excluded addresses (not announced)"
            entryName="excluded address"
            entries={values.excludedAddresses}
            onChange={(excludedAddresses) => update({ excludedAddresses })}
            blank={() => ({ address: '', interface: '' })}
          >
            {addressFields('excludedAddresses', submitted)}
          </EntriesField>

          <Fieldset legend="Takeover">
            <Stack gap="xs">
              <TextField
                label="Preempt delay (seconds)"
                inputMode="numeric"
                placeholder="0"
                {...field('preemptDelay')}
                error={numberError(values.preemptDelay, 0, 1000)}
                hint="How long this router waits after its start before it takes over from one with a lower priority."
              />
              <CheckField
                label="No preemption"
                {...field('noPreempt')}
                hint="This router doesn't take over from one with a lower priority as long as that one works."
              />
              <CheckField
                label="Virtual MAC address (RFC 3768)"
                {...field('virtualMac')}
                hint="Puts the virtual addresses on an interface of their own, with a MAC address that all routers of the group share."
              />
            </Stack>
          </Fieldset>

          <OptionalFieldset
            legend="Tracked interfaces"
            empty={!values.trackedInterfaces.length && !values.ignoreOwnInterface}
          >
            <Stack gap="xs">
              <ListField
                label="Interfaces"
                placeholder="none"
                suggestions={interfaceNames}
                {...field('trackedInterfaces')}
                hint="If one of them goes down, another router takes over."
              />
              <CheckField label="Don't track the group's own interface" {...field('ignoreOwnInterface')} />
            </Stack>
          </OptionalFieldset>

          <OptionalFieldset
            legend="Gratuitous ARP"
            empty={
              !values.garpInterval &&
              !values.garpDelay &&
              !values.garpRepeat &&
              !values.garpRefresh &&
              !values.garpRefreshRepeat
            }
          >
            <VrrpGarpFields
              values={values}
              onChange={update}
              hasField={hasField}
              hint="With at least one value here, this group doesn't use those of the settings at all, and the empty ones are the defaults of VyOS."
            />
          </OptionalFieldset>

          <OptionalFieldset legend="Unicast" empty={!values.peers.length && !values.helloSource}>
            <Stack gap="xs">
              <ListField
                label="Peer addresses"
                placeholder="none, uses multicast"
                {...field('peers')}
                check={sameFamilyError}
                hint="The other routers of the group, for networks without multicast."
              />
              <TextField
                label="Source address"
                {...field('helloSource')}
                error={sameFamilyError(values.helloSource)}
                hint="The address of this router that VRRP messages are sent from."
              />
            </Stack>
          </OptionalFieldset>

          <OptionalFieldset legend="Authentication" empty={!authType && !willHavePassword}>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Type"
                options={['plaintext-password', 'ah']}
                empty="No authentication"
                {...field('authType')}
                error={submitted && !authType && willHavePassword && 'Choose a type, or remove the password.'}
              />
              <SecretField
                label="Password"
                {...field('password')}
                isSet={!!group?.hasPassword}
                path={[...vrrpGroupPath(name), 'authentication', 'password']}
                error={passwordError(submitted)}
                hint="Up to 8 characters, the same on all routers of the group."
              />
            </SimpleGrid>
          </OptionalFieldset>

          <VrrpScriptFields
            values={values}
            onChange={update}
            hasField={hasField}
            healthCheckError={syncGroup && `Not possible, because sync group ${syncGroup.name} has its own.`}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
