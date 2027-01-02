import { Alert, Badge, Button, Divider, Text } from '@mantine/core'
import { useState, type ComponentType, type ReactNode } from 'react'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useInterfaceUses } from '../../hooks/useInterfaceUses'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { keptEntries } from '../../lib/formFields'
import { newVlanId, plainFormat, vlanFormat, vlanIdError, type InterfaceFormat, type VlanValues } from '../../lib/interfaceConfigForm'
import { dhcpDefaultRoute, mtuIpv6Error, type InterfaceOptions } from '../../lib/interfaceOptions'
import {
  interfaceNameError,
  interfacePath,
  nextInterfaceName,
  parseInterfaces,
  parseVlans,
  vlanPath,
  type VlanId,
} from '../../lib/interfaceParse'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { AreaAction } from '../AreaLayout'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import DisableAction from '../DisableAction'
import EntryCards from '../EntryCards'
import LoadError from '../LoadError'
import LoadState from '../LoadState'
import RowAction from '../RowAction'
import CommonOptions from './CommonOptions'
import InterfaceDetails from './InterfaceDetails'
import InterfaceForm, { type InterfaceFormProps, type TypeFieldsProps } from './InterfaceForm'
import { BondBadge, MemberStates } from './MemberStates'
import VlanOptions from './VlanOptions'

/** What is different between the types of interfaces. */
export interface InterfaceType<V extends InterfaceOptions> {
  /** The node below `interfaces`, such as "bonding". */
  node: string
  /** What an interface is, such as "bond". */
  kind: string
  format: InterfaceFormat<V>
  /** What the card says about the options that only this type has. */
  describe?: (iface: V & { name: string }) => (string | false | undefined)[]
  /** Shown next to the name, such as its live state. */
  badges?: (iface: V & { name: string }) => ReactNode
  Fields?: ComponentType<TypeFieldsProps<V>>
  /** The less common fields, if there are more than CommonOptions. */
  Options?: ComponentType<TypeFieldsProps<V>>
  /** Shown in the card above the VLANs, if there is something to show. */
  table?: (iface: V & { name: string }) => ReactNode
  /** Why the interface doesn't work with VLANs of these numbers, if it
   * doesn't. */
  problem?: (iface: V & { name: string }, vlans: string[]) => string | undefined
  /** What the names of new interfaces start with, such as "bond". */
  prefix?: string
  /** For hardware: which of the router's interfaces are of this type. They
   * are shown without any configuration too, and can't be added or deleted. */
  isPort?: (name: string) => boolean
  /** Why VyOS doesn't accept VLANs for this interface, if it doesn't. */
  vlanProblem?: (iface: V) => string | undefined
  /** What is wrong with the ID of a new VLAN, beyond the usual. */
  checkVlanId?: (id: string) => string | undefined
  /** The common fields that this type doesn't have. */
  without?: InterfaceFormProps<V>['without']
  mtuHint?: InterfaceFormProps<V>['mtuHint']
  mtuWarning?: InterfaceFormProps<V>['mtuWarning']
}

type Row<V> = Queued<V & { name: string }>
type Vlan = VlanValues & VlanId

const vlanColumns: Column<Vlan>[] = [
  { label: 'VLAN', render: (vlan) => vlan.id, compare: (a, b) => compareNames(a.id, b.id), mono: true },
  { label: 'Addresses', render: (vlan) => vlan.addresses.join(', '), mono: true },
  { label: 'VRF', render: (vlan) => vlan.vrf, mono: true },
  { label: 'MTU', render: (vlan) => vlan.mtu },
  { label: 'Description', render: (vlan) => vlan.description },
]

/** The page for one type of interfaces, with their VLANs. */
export default function InterfaceCards<V extends InterfaceOptions>({ type }: { type: InterfaceType<V> }) {
  const { node, kind, format, prefix, isPort } = type
  const { rows, data, loaded, isError } = useQueuedConfig('interfaces')
  const live = useInterfaces()
  const uses = useInterfaceUses()
  const [form, setForm] = useState<{ iface?: Row<V> }>()
  const [vlanForm, setVlanForm] = useState<{ parent: Row<V>; vlan?: Vlan }>()

  const configured = rows(
    (tree) => parseInterfaces(tree, node, format.parse),
    (iface) => interfacePath(node, iface.name),
  )
  const vlans = rows(
    (tree) => parseVlans(tree, node, vlanFormat.parse),
    (vlan) => vlanPath(node, vlan),
  )
  const vlansOf = (name: string) => vlans.filter((vlan) => vlan.parent === name)
  const vlansOnRouter = parseVlans(data?.data, node, vlanFormat.parse)

  const vlanIdsOf = (name: string) =>
    vlansOf(name)
      .filter(({ queued }) => queued !== 'deleted')
      .map(({ id }) => id)

  const interfaces = isPort ? withPorts(configured, live.data?.map(({ name }) => name).filter(isPort) ?? [], format) : configured
  const liveOf = (name: string) => live.data?.find((iface) => iface.name === name)
  /** Its state on the router. A new interface has none. */
  const stateOf = (name: string, onRouter: InterfaceOptions | undefined) => {
    const iface = liveOf(name)
    const active = onRouter?.disabled ? undefined : onRouter
    return (
      iface && (
        <InterfaceDetails
          iface={iface}
          dhcp={!!active?.addresses.includes('dhcp')}
          prefixRequests={active?.prefixRequests}
        />
      )
    )
  }
  const isMissing = (name: string) => !!isPort && !!live.data && !liveOf(name)
  // Known ports are better than none if only the live state can't be loaded.
  const showsPorts = !isPort || !!live.data || (live.isError && interfaces.length > 0)

  const warnings = useConnectionWarnings(data?.data)
  const editWarning = (name: string) =>
    warnings.edit(name) && (
      <Alert color="red" py="xs">
        {warnings.edit(name)}
      </Alert>
    )

  /** What stops working without an interface or VLAN, or those `inside`. */
  const deleteWarning = (name: string, inside: Vlan[]) =>
    [warnings.delete(name), uses.warning(name, ...inside.map(({ parent, id }) => `${parent}.${id}`))]
      .filter(Boolean)
      .join(' ')

  function vlanDeleteWarning(vlan: Vlan) {
    const inside = keptEntries(vlansOf(vlan.parent)).filter(({ id }) => id.startsWith(`${vlan.id}.`))
    const ids = new Intl.ListFormat('en').format(inside.map(({ id }) => id))
    return [ids && `Also deletes what is inside: VLAN ${ids}.`, deleteWarning(`${vlan.parent}.${vlan.id}`, inside)]
      .filter(Boolean)
      .join(' ')
  }

  const addButton = prefix ? <Button onClick={() => setForm({})}>Add {kind}</Button> : undefined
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
              {type.badges?.(iface)}
            </>
          )}
          details={(iface) => (
            <>
              {iface.description && <span className="block">{iface.description}</span>}
              {describe(iface, type.describe?.(iface))}
              {type.problem?.(iface, vlanIdsOf(iface.name)) && (
                <Text span inherit c="yellow" className="mt-1 block">
                  {type.problem(iface, vlanIdsOf(iface.name))}
                </Text>
              )}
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
                  warning={deleteWarning(iface.name, vlansOf(iface.name))}
                  warnNew
                  // Or it would delete without the warning.
                  disabled={uses.loading || warnings.loading}
                />
              )}
            </>
          )}
          hideEmpty={(iface) => !type.table?.(iface)}
          table={(parent) => (
            <>
              {type.table?.(parent)}
              {type.table?.(parent) && vlansOf(parent.name).length > 0 && <Divider />}
              {vlansOf(parent.name).length > 0 && (
                <DataTable
                  embedded
                  rows={vlansOf(parent.name)}
                  rowKey={(vlan) => vlan.id}
                  columns={vlanColumns}
                  badges={(vlan) => (
                    <>
                      {vlan.type === 'vif-s' && <Badge color="gray">Outer VLAN</Badge>}
                      {vlan.disabled && <Badge color="gray">Disabled</Badge>}
                    </>
                  )}
                  actions={(vlan) => (
                    <>
                      {vlan.queued !== 'deleted' && (
                        <RowAction kind="edit" target={vlanTarget(vlan)} onClick={() => setVlanForm({ parent, vlan })} />
                      )}
                      <DisableAction
                        row={vlan}
                        path={vlanPath(node, vlan)}
                        target={vlanTarget(vlan)}
                        warning={warnings.disable(`${vlan.parent}.${vlan.id}`)}
                        // Undoing a queued disable changes nothing on the router.
                        enableWarning={
                          vlansOnRouter.find(({ parent, id }) => parent === vlan.parent && id === vlan.id)?.disabled
                            ? warnings.enable(vlan, dhcpDefaultRoute)
                            : undefined
                        }
                        locked={warnings.loading}
                      />
                      <DeleteAction
                        row={vlan}
                        path={vlanPath(node, vlan)}
                        target={vlanTarget(vlan)}
                        warning={vlanDeleteWarning(vlan)}
                        warnNew
                        disabled={uses.loading || warnings.loading}
                      />
                    </>
                  )}
                  empty="No VLANs yet."
                />
              )}
            </>
          )}
          empty={isPort ? `No ${kind}s found on this router.` : `No ${kind}s yet.`}
          emptyAction={addButton}
        />
      </LoadState>

      {form && (
        <InterfaceForm
          kind={kind}
          format={format}
          iface={form.iface}
          initialName={form.iface?.name ?? nextInterfaceName(prefix, interfaces)}
          checkName={(name) => interfaceNameError(name, prefix ?? '', interfaces)}
          path={(name) => interfacePath(node, name)}
          target={target}
          notice={form.iface && ifaceNotice(form.iface.name)}
          disableWarning={form.iface && warnings.disable(form.iface.name, false)}
          unknownNote={form.iface && warnings.unknownNote(form.iface.name)}
          Fields={type.Fields}
          Options={type.Options ?? CommonOptions}
          without={type.without}
          mtuHint={type.mtuHint}
          mtuWarning={type.mtuWarning}
          checkMtu={mtuIpv6Error}
          defaultRoute={dhcpDefaultRoute}
          onClose={() => setForm(undefined)}
        />
      )}
      {vlanForm && (
        <InterfaceForm
          kind={`VLAN to ${vlanForm.parent.name}`}
          format={vlanFormat}
          iface={vlanForm.vlan}
          nameLabel="VLAN ID"
          initialName={vlanForm.vlan?.id ?? ''}
          checkName={(id, values) => vlanIdError(id, values, vlanForm.parent.name, vlansOf(vlanForm.parent.name)) ?? type.checkVlanId?.(id)}
          path={(id, values) => vlanPath(node, vlanIdOf(id, values))}
          target={(id, values) => vlanTarget(vlanIdOf(id, values))}
          notice={vlanNotice()}
          disableWarning={vlanForm.vlan && warnings.disable(`${vlanForm.parent.name}.${vlanForm.vlan.id}`, false)}
          unknownNote={vlanForm.vlan && warnings.unknownNote(`${vlanForm.parent.name}.${vlanForm.vlan.id}`)}
          Options={VlanOptions}
          interfaceName={(id, values) => `${vlanForm.parent.name}.${vlanIdOf(id, values).id}`}
          checkMtu={mtuIpv6Error}
          defaultRoute={dhcpDefaultRoute}
          onClose={() => setVlanForm(undefined)}
        />
      )}
    </>
  )

  function vlanIdOf(id: string, values: VlanValues): VlanId {
    const { parent, vlan } = vlanForm!
    return vlan ?? { parent: parent.name, id: newVlanId(id, values), type: values.type }
  }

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

const vlanTarget = ({ parent, id }: VlanId) => `VLAN ${id} of ${parent}`

/** Adds the ports without any configuration. The others aren't new either
 * when they get their first options. */
function withPorts<V extends InterfaceOptions>(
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

function describe(iface: InterfaceOptions, options: (string | false | undefined)[] = []) {
  const { addresses, vrf, mtu, mac, redirect, mirrorIngress, mirrorEgress, noForwardingIpv4, noForwardingIpv6 } = iface
  const copies = [...new Set([mirrorIngress, mirrorEgress].filter(Boolean))]
  const unrouted = [noForwardingIpv4 && 'IPv4', noForwardingIpv6 && 'IPv6'].filter(Boolean)
  return [
    addresses.join(', ') || 'No addresses',
    vrf && `VRF ${vrf}`,
    ...options,
    mtu && `MTU ${mtu}`,
    mac && `MAC ${mac}`,
    unrouted.length > 0 && `${unrouted.join(' and ')} not routed`,
    copies.length > 0 && `copied to ${copies.join(' and ')}`,
    redirect && `redirected to ${redirect}`,
  ]
    .filter(Boolean)
    .join(' · ')
}
