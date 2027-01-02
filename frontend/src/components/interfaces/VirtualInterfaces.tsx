import { Alert, Badge, Button, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useInterfaceUses } from '../../hooks/useInterfaceUses'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { formatBytes } from '../../lib/formatBytes'
import { child } from '../../lib/configTree'
import { keptEntries } from '../../lib/formFields'
import type { InterfaceFormat } from '../../lib/interfaceConfigForm'
import { mtuIpv6Error, type InterfaceOptions } from '../../lib/interfaceOptions'
import { interfaceNameError, interfaceNode, interfacePath, nextInterfaceName, parseInterfaces } from '../../lib/interfaceParse'
import { isUp } from '../../lib/interfaceState'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { isSameNetwork } from '../../lib/tunnelAddresses'
import type { NetworkInterface } from '../../lib/vyosApi'
import { AreaAction } from '../AreaLayout'
import CommitProblems from '../CommitProblems'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import DisableAction from '../DisableAction'
import { DownUp } from '../InterfacesTable'
import LoadError from '../LoadError'
import LoadState from '../LoadState'
import RowAction from '../RowAction'
import InterfaceForm, { type InterfaceFormProps } from './InterfaceForm'

type Named<V> = V & { name: string }

export interface VirtualInterfaceType<V extends InterfaceOptions>
  extends Pick<
    InterfaceFormProps<V>,
    'Fields' | 'Options' | 'without' | 'addressHint' | 'mtuHint' | 'defaultMtu' | 'isDialUp' | 'defaultRoute'
  > {
  /** The node below `interfaces`, such as "tunnel". */
  node: string
  /** What an interface is, such as "dummy interface". */
  kind: string
  format: InterfaceFormat<V>
  /** What the names of new interfaces start with, such as "tun". */
  prefix: string
  /** The lowest number in these names, if it isn't 0. */
  firstNumber?: number
  /** For a type with a single interface that always exists: its name. */
  only?: string
  /** For types whose traffic VyOS doesn't count completely. */
  noTraffic?: boolean
  /** The configured addresses, if they aren't in `addresses`. */
  addressesOf?: (values: V) => string[]
  /** What is wrong with the MTU, beyond the usual. `mtuOf` returns that of
   * another interface, if it is known. */
  checkMtu?: (values: V, mtuOf: (name: string) => number | undefined) => string | undefined
  /** What keeps VyOS from accepting the interfaces, if no single form can know
   * it. `tree` is the configuration of all types after the commit. */
  problems?: (interfaces: Named<V>[], tree: unknown) => string[]
}

interface VirtualInterfacesProps<V extends InterfaceOptions> {
  type: VirtualInterfaceType<V>
  /** Shown between the state and the addresses. */
  columns?: Column<Named<V>>[]
  /** What "Up" means for this type, if it says little. */
  stateHelp?: string
  /** The colors of "Up" and "Down", if they aren't green and red. */
  stateColor?: (name: string, up: boolean) => string
  /** What the state means for this type, if "Up" and "Down" don't say it.
   * Gets the interface as it is on the router. */
  describeState?: (iface: Named<V>, up: boolean, live: NetworkInterface) => { label: string; color: string }
  /** What to say about an active interface that the router doesn't have, for
   * types that only exist while they are connected. */
  missingState?: { label: string; color: string }
}

/** The page for one type of interfaces that has no VLANs. */
export default function VirtualInterfaces<V extends InterfaceOptions>({
  type,
  columns = [],
  stateHelp,
  stateColor = (_, up) => (up ? 'green' : 'red'),
  describeState = ({ name }, up) => ({ label: up ? 'Up' : 'Down', color: stateColor(name, up) }),
  missingState,
}: VirtualInterfacesProps<V>) {
  const {
    node,
    kind,
    format,
    prefix,
    firstNumber,
    only,
    noTraffic,
    addressesOf = ({ addresses }) => addresses,
    checkMtu,
    problems,
    ...formProps
  } = type
  const has = (field: 'addresses' | 'vrf') => !type.without?.includes(field)
  const { rows, node: queuedNode, data, loaded, isError } = useQueuedConfig('interfaces')
  const queryClient = useQueryClient()
  const live = useInterfaces()
  const warnings = useConnectionWarnings(data?.data)
  const uses = useInterfaceUses()
  const [form, setForm] = useState<{ iface?: Queued<Named<V>> }>()

  const configured = rows(
    (tree) => parseInterfaces(tree, node, format.parse),
    ({ name }) => interfacePath(node, name),
  )
  const interfaces = only ? [theOnly(configured, only, format)] : configured
  const onRouter = parseInterfaces(data?.data, node, format.parse)
  const { tree } = queuedNode((tree) => ({ tree }), ['interfaces'])
  const target = (name: string) => `${kind} ${name}`

  function mtuOf(name: string): number | undefined {
    const [mtu, before] = [tree, data?.data].map((config) => child(interfaceNode(name, config), 'mtu'))
    if (mtu !== undefined) return Number(mtu)
    // With an MTU that is about to be removed, the live one is outdated.
    return before === undefined ? live.data?.find((iface) => iface.name === name)?.mtu : undefined
  }

  const isActive = (name: string) => name === only || onRouter.some((iface) => iface.name === name && !iface.disabled)
  // After a commit, the last answer doesn't know a new interface yet.
  const isOutdated = live.isError || (live.isFetching && queryClient.getQueryState(['interfaces'])?.isInvalidated)

  /** The state on the router. A new or disabled interface has none. */
  function liveOf(name: string): NetworkInterface | undefined {
    return isActive(name) ? live.data?.find((iface) => iface.name === name) : undefined
  }

  const allColumns: Column<Named<V>>[] = [
    {
      label: 'Name',
      render: ({ name }: Named<V>) => name,
      compare: (a: Named<V>, b: Named<V>) => compareNames(a.name, b.name),
      mono: true,
    },
    // Those that only connect others inside VPP aren't in the live state.
    (has('addresses') || !noTraffic) && {
      label: 'State',
      help: stateHelp,
      render: ({ name }: Named<V>) => {
        const iface = liveOf(name)
        const isMissing = !iface && live.data && !isOutdated && isActive(name)
        const state = iface
          ? describeState(onRouter.find((other) => other.name === name) ?? { ...format.blank, name }, isUp(iface), iface)
          : isMissing && missingState
        if (!state) return
        return (
          <Badge component="span" color={state.color} miw="max-content">
            {state.label}
          </Badge>
        )
      },
    },
    ...columns,
    has('addresses') && {
      label: 'Addresses',
      render: (iface: Named<V>) => describeAddresses(addressesOf(iface), liveOf(iface.name)),
      mono: true,
    },
    !noTraffic && {
      label: 'Traffic',
      render: ({ name }: Named<V>) => {
        const { rxBytes, txBytes } = liveOf(name) ?? {}
        return (
          rxBytes !== undefined &&
          txBytes !== undefined && (
            <DownUp down={formatBytes(rxBytes)} up={formatBytes(txBytes)} labels={['Received', 'Sent']} />
          )
        )
      },
      mono: true,
    },
    { label: 'Description', render: ({ description }: Named<V>) => description },
  ].filter((column) => column !== false)

  const addButton = only ? undefined : <Button onClick={() => setForm({})}>Add {kind}</Button>
  const editWarning = form?.iface && warnings.edit(form.iface.name)

  return (
    <>
      {addButton && <AreaAction>{addButton}</AreaAction>}

      {live.isError && interfaces.length > 0 && <LoadError>Failed to load the live state of the interfaces.</LoadError>}
      <LoadState loaded={loaded} isError={isError} error="Failed to load interface configuration.">
        <CommitProblems problems={problems?.(keptEntries(interfaces), tree) ?? []} />
        <DataTable
          rows={interfaces}
          rowKey={({ name }) => name}
          columns={allColumns}
          badges={({ disabled, vrf }) => (
            <>
              {disabled && <Badge color="gray">Disabled</Badge>}
              {!only && has('vrf') && vrf && (
                <Badge color="gray" variant="outline" tt="none">
                  VRF {vrf}
                </Badge>
              )}
            </>
          )}
          actions={(iface) => (
            <>
              {iface.queued !== 'deleted' && (
                <RowAction kind="edit" target={target(iface.name)} onClick={() => setForm({ iface })} />
              )}
              {!type.without?.includes('disabled') && (
                <DisableAction
                  row={iface}
                  path={interfacePath(node, iface.name)}
                  target={target(iface.name)}
                  warning={warnings.disable(iface.name)}
                  // Undoing a queued disable changes nothing on the router.
                  enableWarning={
                    onRouter.find(({ name }) => name === iface.name)?.disabled
                      ? warnings.enable(iface, type.defaultRoute)
                      : undefined
                  }
                  // Or it would disable without the question about the own connection.
                  locked={warnings.loading}
                />
              )}
              {(!only || iface.queued === 'deleted') && (
                <DeleteAction
                  row={iface}
                  path={interfacePath(node, iface.name)}
                  target={target(iface.name)}
                  warning={[warnings.delete(iface.name), uses.warning(iface.name)].filter(Boolean).join(' ')}
                  warnNew
                  // Or it would delete without the warning.
                  disabled={uses.loading || warnings.loading}
                />
              )}
            </>
          )}
          empty={`No ${kind}s yet.`}
          emptyAction={addButton}
        />
      </LoadState>

      {form && (
        <InterfaceForm
          {...formProps}
          kind={kind}
          format={format}
          iface={form.iface}
          initialName={form.iface?.name ?? nextInterfaceName(prefix, interfaces, firstNumber)}
          checkName={(name) => interfaceNameError(name, prefix, interfaces, firstNumber)}
          path={(name) => interfacePath(node, name)}
          target={target}
          disableWarning={form.iface && warnings.disable(form.iface.name, false)}
          unknownNote={form.iface && warnings.unknownNote(form.iface.name)}
          notice={
            editWarning && (
              <Alert color="red" py="xs">
                {editWarning}
              </Alert>
            )
          }
          checkMtu={(values) => checkMtu?.(values, mtuOf) ?? mtuIpv6Error(values)}
          onClose={() => setForm(undefined)}
        />
      )}
    </>
  )
}

/** The configured addresses, and those that the router has besides. */
function describeAddresses(configured: string[], live: NetworkInterface | undefined) {
  const others = (live?.addresses ?? []).filter(
    ({ address, scope }) =>
      scope !== 'link' && !configured.some((other) => isSameNetwork(other.split('/')[0], address)),
  )
  if (configured.length + others.length === 0) return
  return (
    <>
      {configured.map((address) => (
        <span key={address} className="block">
          {address}
        </span>
      ))}
      {others.map(({ address, prefixLen }) => (
        <Text key={address} span inherit c="dimmed" className="block">
          {address}/{prefixLen} (automatic)
        </Text>
      ))}
    </>
  )
}

/** It isn't new when it gets its first options. */
function theOnly<V extends InterfaceOptions>(
  configured: Queued<Named<V>>[],
  name: string,
  { blank }: InterfaceFormat<V>,
): Queued<Named<V>> {
  const iface: Queued<Named<V>> = configured.find((other) => other.name === name) ?? { ...blank, name }
  return iface.queued === 'new' ? { ...iface, queued: 'changed' } : iface
}
