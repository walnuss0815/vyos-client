import { SimpleGrid, Stack } from '@mantine/core'
import { useState, type ComponentType, type ReactNode } from 'react'
import { descriptionError, numberError } from '../../lib/fieldChecks'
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
}

interface InterfaceFormProps<V extends InterfaceOptions> {
  /** What it is, such as "bond" or "VLAN". */
  kind: string
  format: InterfaceFormat<V>
  /** undefined = adding a new one. */
  iface?: V
  nameLabel?: string
  /** The name of `iface`, or one to suggest. */
  initialName: string
  /** What is wrong with the name of a new one, if anything. */
  checkName: (name: string) => string | undefined
  path: (name: string) => string[]
  /** What the commit bar calls it, such as "bond bond0". */
  target: (name: string) => string
  /** Shown above the fields, such as a warning or the live state. */
  notice?: ReactNode
  /** The fields that only this type of interface has. */
  Fields?: ComponentType<TypeFieldsProps<V>>
  /** The less common fields, below the others. */
  Options?: ComponentType<TypeFieldsProps<V>>
  /** For types that have no MAC address and can't use DHCP. */
  isTunnel?: boolean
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
  initialName,
  checkName,
  path,
  target,
  notice,
  Fields,
  Options,
  isTunnel,
  isDialUp,
  defaultMtu = '1500',
  checkMtu,
  defaultRoute,
  onClose,
}: InterfaceFormProps<V>) {
  const [nameInput, setNameInput] = useState(initialName)
  const [values, setValues] = useState<V>(iface ?? format.blank)

  const name = nameInput.trim()
  const ops = format.toOps(path(name), iface, values)

  function update(changed: Partial<InterfaceOptions> | Partial<V>) {
    setValues((v) => ({ ...v, ...changed }))
  }

  const typeProps = { name, isNew: !iface, values, update }

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: iface ? 'changed' : 'new',
      text: target(name) + (description && `: ${description}`),
    })
  }

  return (
    <FormDrawer
      title={iface ? `Edit ${target(name)}` : `Add ${kind}`}
      dirty={iface ? ops.length > 0 : name !== initialName || values !== format.blank}
      warning={
        defaultRoute?.(values) !== (iface && defaultRoute?.(iface)) &&
        'This can change the default route of the router. If you reach this app from another network, you can lose access. Use Safe apply for such a change.'
      }
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {notice}
          <SimpleGrid cols={2} spacing="xs">
            <TextField
              label={nameLabel}
              required={!iface}
              data-autofocus={iface ? undefined : true}
              disabled={!!iface}
              value={nameInput}
              onChange={setNameInput}
              error={!iface && (submitted || name) && checkName(name)}
            />
            <TextField
              label="Description"
              data-autofocus={iface ? true : undefined}
              value={values.description}
              onChange={(description) => update({ description })}
              error={descriptionError(values.description)}
            />
          </SimpleGrid>
          {Fields && <Fields {...typeProps} submitted={submitted} />}
          {!isDialUp && (
            <>
              <ListField
                label="Addresses"
                placeholder="192.0.2.1/24"
                suggestions={isTunnel ? [] : ['dhcp', 'dhcpv6']}
                value={values.addresses}
                onChange={(addresses) => update({ addresses })}
                check={isTunnel ? staticAddressError : interfaceAddressError}
                hint={
                  isTunnel
                    ? 'Addresses of this router in the tunnel, with the prefix length of the whole tunnel network.'
                    : 'Addresses with a prefix length. Choose dhcp or dhcpv6 to get one from the network.'
                }
              />
              <SimpleGrid cols={2} spacing="xs">
                <VrfField value={values.vrf} onChange={(vrf) => update({ vrf })} />
                <TextField
                  label="MTU"
                  inputMode="numeric"
                  placeholder={defaultMtu}
                  value={values.mtu}
                  onChange={(mtu) => update({ mtu })}
                  error={numberError(values.mtu, 68, 16000) ?? checkMtu?.(values)}
                  hint={`The size of the largest packet in bytes.${isTunnel ? '' : " A VLAN can't have more than its interface."}`}
                />
                {!isTunnel && (
                  <TextField
                    label="MAC address"
                    value={values.mac}
                    onChange={(mac) => update({ mac })}
                    error={macError(values.mac)}
                    hint="Only to use another one than the interface has by itself."
                  />
                )}
              </SimpleGrid>
            </>
          )}
          {Options && <Options {...typeProps} submitted={submitted} />}
          <CheckField label="Disabled" value={values.disabled} onChange={(disabled) => update({ disabled })} />
        </Stack>
      )}
    </FormDrawer>
  )
}
