import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState, type ComponentType, type ReactNode } from 'react'
import { DEFAULT_ROUTE_CHANGE } from '../../hooks/useConnectionWarnings'
import { useOps } from '../../hooks/useOps'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { withoutHidden, type HasField } from '../../lib/formFields'
import {
  interfaceAddressError,
  macError,
  staticAddressError,
  type InterfaceFormat,
} from '../../lib/interfaceConfigForm'
import type { InterfaceOptions } from '../../lib/interfaceOptions'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import TextField from '../TextField'
import VrfField from '../VrfField'

export interface TypeFieldsProps<V> {
  /** The name of the interface, which can still change for a new one. */
  name: string
  isNew: boolean
  values: V
  update: (changed: Partial<InterfaceOptions> | Partial<V>) => void
  submitted: boolean
  hasField: HasField
}

export interface InterfaceFormProps<V extends InterfaceOptions> {
  /** What it is, such as "bond" or "VLAN". */
  kind: string
  format: InterfaceFormat<V>
  /** undefined = adding a new one. */
  iface?: V
  nameLabel?: string
  /** What the router calls the interface, if the name is only a part of it. */
  interfaceName?: (name: string, values: V) => string
  /** The name of `iface`, or one to suggest. */
  initialName: string
  /** What is wrong with the name of a new one, if anything. */
  checkName: (name: string, values: V) => string | undefined
  path: (name: string, values: V) => string[]
  /** What the commit bar calls it, such as "bond bond0". */
  target: (name: string, values: V) => string
  /** Shown above the fields, such as a warning or the live state. */
  notice?: ReactNode
  /** The fields that only this type of interface has. */
  Fields?: ComponentType<TypeFieldsProps<V>>
  /** The less common fields, below the others. */
  Options?: ComponentType<TypeFieldsProps<V>>
  /** The common fields that this type doesn't have. */
  without?: ('addresses' | 'dhcp' | 'vrf' | 'mtu' | 'mac' | 'disabled')[]
  addressHint?: string
  mtuHint?: (values: V) => string
  /** One line in yellow for the form of an existing interface: what the app can't tell about lost access. */
  unknownNote?: string
  /** What can stop working once the interface is disabled, for the checkbox. Undefined for a new one. */
  disableWarning?: string
  /** What to say in yellow next to the MTU, such as what a removed number leaves behind. `iface` is undefined for a new one. */
  mtuWarning?: (values: V, iface: V | undefined) => string | undefined
  /** For types that get their address when they connect. Their VRF and MTU
   * are in `Options`. */
  isDialUp?: boolean
  defaultMtu?: string
  /** What is wrong with the MTU, beyond the usual. */
  checkMtu?: (values: V) => string | undefined
  /** The default route that the interface brings, as a text that changes with
   * it. */
  defaultRoute?: (values: V) => string | undefined
  onClose: () => void
}

/** The drawer to add or edit an interface or a VLAN. */
export default function InterfaceForm<V extends InterfaceOptions>({
  kind,
  format,
  iface,
  nameLabel = 'Name',
  interfaceName = (name) => name,
  initialName,
  checkName,
  path,
  target,
  notice,
  Fields,
  Options,
  without = [],
  addressHint = 'Addresses with a prefix length. Choose dhcp or dhcpv6 to get one from the network.',
  mtuHint = () => "The size of the largest packet in bytes. A VLAN can't have more than its interface.",
  mtuWarning,
  disableWarning,
  unknownNote,
  isDialUp,
  defaultMtu = '1500',
  checkMtu,
  defaultRoute,
  onClose,
}: InterfaceFormProps<V>) {
  const [nameInput, setNameInput] = useState(initialName)
  const { hasField: hasInBlank } = useOps(
    () => format.toOps(path(initialName, format.blank), undefined, format.blank),
    () => {},
  )
  const [initial, setInitial] = useState<V>(() => iface ?? withoutHidden(format.blank, hasInBlank))
  const [values, setValues] = useState(initial)

  const name = nameInput.trim()
  const { ops, hasField } = useOps(
    () => format.toOps(path(name, values), iface, values),
    (clean) => {
      const cleaned = clean(values, iface)
      setValues(cleaned)
      // A new form without any input stays one.
      if (values === initial) setInitial(cleaned)
    },
  )

  function update(changed: Partial<InterfaceOptions> | Partial<V>) {
    setValues((v) => ({ ...v, ...changed }))
  }

  const has = (field: (typeof without)[number]) =>
    !without.includes(field) && (field === 'dhcp' || hasField<InterfaceOptions>(values, field))
  const typeProps = { name: interfaceName(name, values), isNew: !iface, values, update, hasField }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: iface ? 'changed' : 'new',
      text: target(name, values) + (description && `: ${description}`),
    })
  }

  return (
    <FormDrawer
      title={iface ? `Edit ${target(name, values)}` : `Add ${kind}`}
      dirty={iface ? ops.length > 0 : name !== initialName || values !== initial}
      danger
      warning={
        defaultRoute?.(values) !== (iface && defaultRoute?.(iface)) &&
        DEFAULT_ROUTE_CHANGE
      }
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {notice}
          {unknownNote && (
            // Not an alert: it is no problem of the form, and most forms of an area would have one.
            <Alert role="note" color="yellow" py="xs">
              {unknownNote}
            </Alert>
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label={nameLabel}
              required={!iface}
              data-autofocus={iface ? undefined : true}
              locked={!!iface}
              value={nameInput}
              onChange={setNameInput}
              error={!iface && (submitted || name) && checkName(name, values)}
            />
            <TextField
              label="Description"
              data-autofocus={iface ? true : undefined}
              value={values.description}
              onChange={(description) => update({ description })}
              error={descriptionError(values.description)}
              hidden={!hasField(values, 'description')}
            />
          </SimpleGrid>
          {Fields && <Fields {...typeProps} submitted={submitted} />}
          {!isDialUp && (
            <>
              {has('addresses') && (
                <ListField
                  label="Addresses"
                  placeholder="192.0.2.1/24"
                  suggestions={has('dhcp') ? ['dhcp', 'dhcpv6'] : []}
                  value={values.addresses}
                  onChange={(addresses) => update({ addresses })}
                  check={has('dhcp') ? interfaceAddressError : staticAddressError}
                  hint={addressHint}
                />
              )}
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                {has('vrf') && <VrfField value={values.vrf} onChange={(vrf) => update({ vrf })} />}
                {has('mtu') && (
                  <TextField
                    label="MTU"
                    inputMode="numeric"
                    placeholder={defaultMtu}
                    value={values.mtu}
                    onChange={(mtu) => update({ mtu })}
                    error={numberError(values.mtu, 68, 16000) ?? checkMtu?.(values)}
                    hint={mtuHint(values)}
                  />
                )}
                {has('mac') && (
                  <TextField
                    label="MAC address"
                    value={values.mac}
                    onChange={(mac) => update({ mac })}
                    error={macError(values.mac)}
                    hint="Only to use another one than the interface has by itself."
                  />
                )}
              </SimpleGrid>
              {has('mtu') && mtuWarning?.(values, iface) && (
                <Alert color="yellow" py="xs">
                  {mtuWarning(values, iface)}
                </Alert>
              )}
            </>
          )}
          {Options && <Options {...typeProps} submitted={submitted} />}
          {has('disabled') && (
            <CheckField label="Disabled" value={values.disabled} onChange={(disabled) => update({ disabled })} />
          )}
          {has('disabled') && values.disabled && !iface?.disabled && disableWarning && (
            <Alert color="red" py="xs">
              {disableWarning}
            </Alert>
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}
