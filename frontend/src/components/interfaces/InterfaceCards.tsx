import { Alert, Badge, Button } from '@mantine/core'
import { useState, type ComponentType, type ReactNode } from 'react'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { newNameError } from '../../lib/fieldChecks'
import { plainFormat, type InterfaceFormat, type InterfaceValues } from '../../lib/interfaceConfigForm'
import { interfacePath, interfacesUnder, parseInterfaces, parseVlans, vlanPath } from '../../lib/interfaceParse'
import { interfaceWithAddress } from '../../lib/interfaceType'
import type { Queued } from '../../lib/queuedRows'
import { compareNames, compareNumbers } from '../../lib/sortable'
import { AreaAction } from '../AreaLayout'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import EntryCards from '../EntryCards'
import LoadError from '../LoadError'
import LoadState from '../LoadState'
import RowAction from '../RowAction'
import InterfaceDetails from './InterfaceDetails'
import InterfaceForm, { type TypeFieldsProps } from './InterfaceForm'
import { BondBadge, MemberStates } from './MemberStates'

/** What is different between the types of interfaces. */
export interface InterfaceType<V extends InterfaceValues> {
  /** The node below `interfaces`, such as "bonding". */
  node: string
  /** What an interface is, such as "bond". */
  kind: string
  format: InterfaceFormat<V>
  /** What the card says about the options that only this type has. */
  describe?: (iface: V) => (string | false)[]
  Fields?: ComponentType<TypeFieldsProps<V>>
  /** What the names of new interfaces start with, such as "bond". */
  prefix?: string
  /** For hardware: which of the router's interfaces are of this type. They
   * are shown without any configuration too, and can't be added or deleted. */
  isPort?: (name: string) => boolean
  /** Why VyOS doesn't accept VLANs for this interface, if it doesn't. */
  vlanProblem?: (iface: V) => string | undefined
  /** What is wrong with the ID of a new VLAN, beyond the usual. */
  checkVlanId?: (id: string) => string | undefined
}

type Row<V> = Queued<V & { name: string }>
type Vlan = InterfaceValues & { parent: string; id: string }

const vlanColumns: Column<Vlan>[] = [
  { label: 'VLAN', render: (vlan) => vlan.id, compare: (a, b) => compareNumbers(Number(a.id), Number(b.id)), mono: true },
  { label: 'Addresses', render: (vlan) => vlan.addresses.join(', '), mono: true },
  { label: 'VRF', render: (vlan) => vlan.vrf, mono: true },
  { label: 'MTU', render: (vlan) => vlan.mtu },
  { label: 'Description', render: (vlan) => vlan.description },
]

/** The page for one type of interfaces, with their VLANs. */
export default function InterfaceCards<V extends InterfaceValues>({ type }: { type: InterfaceType<V> }) {
  const { node, kind, format, prefix, isPort } = type
  const { rows, data, loaded, isError } = useQueuedConfig('interfaces')
  const live = useInterfaces()
  const [form, setForm] = useState<{ iface?: Row<V> }>()
  const [vlanForm, setVlanForm] = useState<{ parent: Row<V>; vlan?: Vlan }>()

  const configured = rows(
    (tree) => parseInterfaces(tree, node, format.parse),
    (iface) => interfacePath(node, iface.name),
  )
  const vlans = rows(
    (tree) => parseVlans(tree, node, plainFormat.parse),
    (vlan) => vlanPath(node, vlan),
  )
  const vlansOf = (name: string) => vlans.filter((vlan) => vlan.parent === name)

  const interfaces = isPort ? withPorts(configured, live.data?.map(({ name }) => name).filter(isPort) ?? [], format) : configured
  const liveOf = (name: string) => live.data?.find((iface) => iface.name === name)
  /** Its state on the router. A new interface has none. */
  const stateOf = (name: string, onRouter: InterfaceValues | undefined) => {
    const iface = liveOf(name)
    return iface && <InterfaceDetails iface={iface} dhcp={!!onRouter?.addresses.includes('dhcp') && !onRouter.disabled} />
  }
  const isMissing = (name: string) => !!isPort && !!live.data && !liveOf(name)
  // Known ports are better than none if only the live state can't be loaded.
  const showsPorts = !isPort || !!live.data || (live.isError && interfaces.length > 0)

  const own = interfaceWithAddress(window.location.hostname, live.data)
  // What the router uses now, not what is queued.
  const underOwn = own ? interfacesUnder(own, data?.data) : []
  /** How the browser is connected, if that needs the interface `name`. */
  const connection = (name: string) =>
    underOwn.includes(name)
      ? `You are connected to this app through ${own}${own === name ? '' : ', which runs over this interface'}.`
      : undefined
  const editWarning = (name: string) =>
    connection(name) && (
      <Alert color="yellow" py="xs">
        {connection(name)} If you {own === name ? 'change its addresses or VRF, or disable it' : 'change or disable it'},
        you can lose access. Use Safe apply for such a change.
      </Alert>
    )
  const deleteWarning = (name: string) =>
    connection(name) && `${connection(name)} If you delete it, you can lose access.`

  const addButton = prefix && <Button onClick={() => setForm({})}>Add {kind}</Button>
  const target = (name: string) => `${kind} ${name}`

  return (
    <>
      {addButton && <AreaAction>{addButton}</AreaAction>}

      {!isPort && live.isError && interfaces.length > 0 && <LoadError>Failed to load the live state of the interfaces.</LoadError>}
      <LoadState
        loaded={loaded && showsPorts}
        isError={isError || (!!isPort && live.isError)}
        error="Failed to load interface configuration."
      >
        <EntryCards
          entries={interfaces}
          name={(iface) => iface.name}
          kind={kind}
          badges={(iface) => (
            <>
              {iface.disabled && <Badge color="gray">Disabled</Badge>}
              {isMissing(iface.name) && <Badge color="red">Not present</Badge>}
              <BondBadge name={iface.name} interfaces={live.data} />
            </>
          )}
          details={(iface) => (
            <>
              {iface.description && <span className="block">{iface.description}</span>}
              {describe(iface, type.describe?.(iface))}
              <MemberStates name={iface.name} interfaces={live.data} />
            </>
          )}
          rowName="VLAN"
          rowCount={(iface) => vlansOf(iface.name).length}
          onAddRow={(parent) => setVlanForm({ parent })}
          actions={(iface) => (
            <>
              {iface.queued !== 'deleted' && (
                <RowAction kind="edit" target={target(iface.name)} onClick={() => setForm({ iface })} />
              )}
              {/* The configuration of a port can be deleted in the Config Tree. */}
              {(!isPort || iface.queued === 'deleted') && (
                <DeleteAction
                  row={iface}
                  path={interfacePath(node, iface.name)}
                  target={target(iface.name)}
                  warning={deleteWarning(iface.name)}
                />
              )}
            </>
          )}
          hideEmpty
          table={(parent) => (
            <DataTable
              embedded
              rows={vlansOf(parent.name)}
              rowKey={(vlan) => vlan.id}
              columns={vlanColumns}
              badges={(vlan) => vlan.disabled && <Badge color="gray">Disabled</Badge>}
              actions={(vlan) => (
                <>
                  {vlan.queued !== 'deleted' && (
                    <RowAction kind="edit" target={vlanTarget(vlan)} onClick={() => setVlanForm({ parent, vlan })} />
                  )}
                  <DeleteAction
                    row={vlan}
                    path={vlanPath(node, vlan)}
                    target={vlanTarget(vlan)}
                    warning={deleteWarning(`${vlan.parent}.${vlan.id}`)}
                  />
                </>
              )}
              empty="No VLANs yet."
            />
          )}
          empty={isPort ? `No ${kind}s found on this router.` : `No ${kind}s yet.`}
        />
      </LoadState>

      {form && (
        <InterfaceForm
          kind={kind}
          format={format}
          iface={form.iface}
          initialName={form.iface?.name ?? nextName(prefix, interfaces)}
          checkName={(name) =>
            newNameError(name, interfaces) ??
            (new RegExp(`^${prefix}\\d+$`).test(name) ? undefined : `Use "${prefix}" and a number, like ${prefix}0.`)
          }
          path={(name) => interfacePath(node, name)}
          target={target}
          notice={form.iface && ifaceNotice(form.iface.name)}
          Fields={type.Fields}
          onClose={() => setForm(undefined)}
        />
      )}
      {vlanForm && (
        <InterfaceForm
          kind={`VLAN to ${vlanForm.parent.name}`}
          format={plainFormat}
          iface={vlanForm.vlan}
          nameLabel="VLAN ID"
          initialName={vlanForm.vlan?.id ?? ''}
          checkName={(id) => vlanIdError(id, vlansOf(vlanForm.parent.name)) ?? type.checkVlanId?.(id)}
          path={(id) => vlanPath(node, { parent: vlanForm.parent.name, id })}
          target={(id) => vlanTarget({ parent: vlanForm.parent.name, id })}
          notice={vlanNotice()}
          onClose={() => setVlanForm(undefined)}
        />
      )}
    </>
  )

  function ifaceNotice(name: string): ReactNode {
    if (isMissing(name)) return missingNotice
    return (
      <>
        {editWarning(name)}
        {stateOf(name, parseInterfaces(data?.data, node, plainFormat.parse).find((iface) => iface.name === name))}
      </>
    )
  }

  function vlanNotice(): ReactNode {
    const { parent, vlan } = vlanForm!
    const problem = type.vlanProblem?.(parent)
    if (isMissing(parent.name)) return missingNotice
    const name = vlan && `${parent.name}.${vlan.id}`
    return (
      <>
        {(name && editWarning(name)) ??
          (problem && (
            <Alert color="yellow" py="xs">
              {problem}
            </Alert>
          ))}
        {name &&
          stateOf(
            name,
            parseVlans(data?.data, node, plainFormat.parse).find(
              (other) => other.parent === parent.name && other.id === vlan.id,
            ),
          )}
      </>
    )
  }
}

const missingNotice = (
  <Alert color="yellow" py="xs">
    The router doesn't have this port at the moment. VyOS only accepts changes to it once it is there.
  </Alert>
)

const vlanTarget = ({ parent, id }: { parent: string; id: string }) => `VLAN ${id} of ${parent}`

/** Adds the ports without any configuration. The others aren't new either
 * when they get their first options. */
function withPorts<V extends InterfaceValues>(
  configured: Row<V>[],
  ports: string[],
  format: InterfaceFormat<V>,
): Row<V>[] {
  const unconfigured = ports.filter((name) => !configured.some((iface) => iface.name === name))
  return [
    ...configured.map((iface) => (iface.queued === 'new' ? { ...iface, queued: 'changed' as const } : iface)),
    ...unconfigured.map((name) => ({ ...format.blank, name })),
  ].sort((a, b) => compareNames(a.name, b.name))
}

function describe({ addresses, vrf, mtu, mac }: InterfaceValues, options: (string | false)[] = []) {
  return [
    addresses.join(', ') || 'No addresses',
    vrf && `VRF ${vrf}`,
    ...options,
    mtu && `MTU ${mtu}`,
    mac && `MAC ${mac}`,
  ]
    .filter(Boolean)
    .join(' · ')
}

function nextName(prefix: string | undefined, interfaces: { name: string }[]): string {
  let number = 0
  while (interfaces.some(({ name }) => name === `${prefix}${number}`)) number++
  return `${prefix}${number}`
}

function vlanIdError(id: string, vlans: Queued<Vlan>[]): string | undefined {
  if (!/^(0|[1-9]\d*)$/.test(id) || Number(id) > 4094) return 'Enter a number from 0 to 4094.'
  return newNameError(
    `VLAN ${id}`,
    vlans.map((vlan) => ({ name: `VLAN ${vlan.id}`, queued: vlan.queued })),
  )
}
