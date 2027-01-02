import { Alert, Badge, Button, Text } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import EntryCards from '../../components/EntryCards'
import InterfaceForm from '../../components/interfaces/InterfaceForm'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import DeviceDialog from '../../components/wireguard/DeviceDialog'
import PeerForm from '../../components/wireguard/PeerForm'
import { peerStateColumns } from '../../components/wireguard/PeerState'
import { WireguardFields, WireguardOptions } from '../../components/wireguard/WireguardFields'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useRouterPublicKeys } from '../../hooks/usePublicKeys'
import { useRouterAddresses } from '../../hooks/useRouterAddresses'
import { useWireguardStates } from '../../hooks/useWireguardStates'
import { keptEntries } from '../../lib/formFields'
import { mtuIpv6Error } from '../../lib/interfaceOptions'
import { interfaceNameError, nextInterfaceName, parseInterfaces } from '../../lib/interfaceParse'
import { TUNNEL_ADDRESS_HINT, type InterfaceFormat } from '../../lib/interfaceConfigForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import {
  nextPort,
  parseAllPeers,
  wireguardFormat,
  wireguardPath,
  type InterfacePeer,
  type WireguardValues,
} from '../../lib/wireguardForm'
import { createKeyPair, type KeyPair } from '../../lib/wireguardKeys'

const KIND = 'WireGuard interface'

type Row = Queued<WireguardValues & { name: string }>

const peerTarget = ({ iface, name }: InterfacePeer) => `WireGuard peer ${name} of ${iface}`

export default function WireguardPage() {
  const states = useWireguardStates()
  const { rows, data, loaded, isError } = states.config
  const warnings = useConnectionWarnings(data?.data)
  const routerAddresses = useRouterAddresses()
  const [form, setForm] = useState<{ iface?: Row; format: InterfaceFormat<WireguardValues> }>()
  const [peerForm, setPeerForm] = useState<{ iface: Row; peer?: Queued<InterfacePeer>; keys?: KeyPair }>()
  const [device, setDevice] = useState<{ name: string; config: string }>()

  const interfaces = rows(
    (tree) => parseInterfaces(tree, 'wireguard', wireguardFormat.parse),
    ({ name }) => wireguardPath(name),
  )
  const peers = rows(parseAllPeers, ({ iface, name }) => wireguardPath(iface, 'peer', name))
  const peersOf = (iface: string) => peers.filter((peer) => peer.iface === iface)
  const publicKeyOf = useRouterPublicKeys(
    interfaces.map(({ name }) => name),
    states.publicKeyOf,
  )

  const remaining = keptEntries(interfaces)
  const peerWarning = (iface: string) =>
    warnings.connection(iface)
      ? `You are connected to this app through ${iface}. If this peer is your own device, you can lose access. Use Safe apply for such a change.`
      : undefined
  // The buttons ask in general terms if the connection isn't known. The form has its own line.
  const peerQuestion = (iface: string) => peerWarning(iface) ?? warnings.unknown(iface)

  const columns: Column<InterfacePeer>[] = [
    { label: 'Peer', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    { label: 'Allowed addresses', render: ({ allowedIps }) => allowedIps.join(', '), mono: true },
    ...peerStateColumns<InterfacePeer>((peer) => states.peerOf(peer.iface, peer.name)),
    { label: 'Description', render: ({ description }) => description },
  ]

  const addInterface = () =>
    setForm({ format: { ...wireguardFormat, blank: { ...wireguardFormat.blank, port: nextPort(remaining) } } })

  /** Creates the keys before the form opens, so that it can queue at once. */
  async function addPeer(iface: Row) {
    const keys = await createKeyPair().catch(() => undefined)
    setPeerForm({ iface, keys })
  }

  const addButton = <Button onClick={addInterface}>Add interface</Button>

  return (
    <>
      <AreaAction>
        {addButton}
      </AreaAction>

      {states.query.isError && loaded && <LoadError>Failed to load the state of the peers.</LoadError>}
      <LoadState loaded={loaded} isError={isError} error="Failed to load interface configuration.">
        <CommitProblems
          problems={remaining
            .filter(({ isSet }) => !isSet.privateKey)
            .map(({ name }) => `${name} needs a private key. Edit it to create one.`)}
        />
        <EntryCards
          entries={interfaces}
          name={({ name }) => name}
          kind={KIND}
          badges={(iface) => iface.disabled && <Badge color="gray">Disabled</Badge>}
          details={(iface) => (
            <>
              {iface.description && <span className="block">{iface.description}</span>}
              {describe(iface)}
              {publicKeyOf(iface.name) && (
                <span className="block">
                  Public key:{' '}
                  <Text span inherit ff="monospace">
                    {publicKeyOf(iface.name)}
                  </Text>
                </span>
              )}
            </>
          )}
          rowName="peer"
          rowCount={({ name }) => peersOf(name).length}
          onAddRow={(iface) => void addPeer(iface)}
          actions={(iface) => (
            <>
              {iface.queued !== 'deleted' && (
                <RowAction
                  kind="edit"
                  target={`${KIND} ${iface.name}`}
                  onClick={() => setForm({ iface, format: wireguardFormat })}
                />
              )}
              <DeleteAction
                row={iface}
                path={wireguardPath(iface.name)}
                target={`${KIND} ${iface.name}`}
                warning={warnings.delete(iface.name)}
                disabled={warnings.loading}
              />
            </>
          )}
          table={(iface) => (
            <DataTable
              embedded
              rows={peersOf(iface.name)}
              rowKey={({ name }) => name}
              columns={columns}
              badges={(peer) => peer.disabled && <Badge color="gray">Disabled</Badge>}
              actions={(peer) => (
                <>
                  {peer.queued !== 'deleted' && (
                    <RowAction kind="edit" target={peerTarget(peer)} onClick={() => setPeerForm({ iface, peer })} />
                  )}
                  <DisableAction
                    row={peer}
                    path={wireguardPath(peer.iface, 'peer', peer.name)}
                    target={peerTarget(peer)}
                    warning={peerQuestion(peer.iface)}
                    locked={warnings.loading}
                  />
                  <DeleteAction
                    row={peer}
                    path={wireguardPath(peer.iface, 'peer', peer.name)}
                    target={peerTarget(peer)}
                    warning={peerQuestion(peer.iface)}
                    disabled={warnings.loading}
                  />
                </>
              )}
              empty="No peers yet."
            />
          )}
          empty="No WireGuard interfaces yet."
          emptyAction={addButton}
        />
      </LoadState>

      {form && (
        <InterfaceForm
          kind={KIND}
          format={form.format}
          iface={form.iface}
          initialName={form.iface?.name ?? nextInterfaceName('wg', interfaces)}
          checkName={(name) => interfaceNameError(name, 'wg', interfaces)}
          path={(name) => wireguardPath(name)}
          target={(name) => `${KIND} ${name}`}
          notice={
            form.iface &&
            warnings.edit(form.iface.name) && (
              <Alert color="red" py="xs">
                {warnings.edit(form.iface.name)}
              </Alert>
            )
          }
          disableWarning={form.iface && warnings.disable(form.iface.name, false)}
          unknownNote={form.iface && warnings.unknownNote(form.iface.name)}
          Fields={WireguardFields}
          Options={WireguardOptions}
          without={['dhcp', 'mac']}
          addressHint={TUNNEL_ADDRESS_HINT}
          mtuHint={() => 'The size of the largest packet in bytes.'}
          defaultMtu="1420"
          checkMtu={mtuIpv6Error}
          onClose={() => setForm(undefined)}
        />
      )}
      {peerForm && (
        <PeerForm
          iface={{ ...peerForm.iface, publicKey: publicKeyOf(peerForm.iface.name) }}
          peer={peerForm.peer}
          peers={peersOf(peerForm.iface.name)}
          keys={peerForm.keys}
          routerAddresses={routerAddresses}
          warning={peerForm.peer && peerWarning(peerForm.iface.name)}
          note={peerForm.peer && warnings.unknownNote(peerForm.iface.name)}
          // The drawer gives the focus back first, for the dialog to return it.
          onDevice={(config) => setTimeout(() => setDevice(config))}
          onClose={() => setPeerForm(undefined)}
        />
      )}
      {device && <DeviceDialog {...device} onClose={() => setDevice(undefined)} />}
    </>
  )
}

function describe({ addresses, port, vrf, mtu }: WireguardValues) {
  return [addresses.join(', ') || 'No addresses', port && `port ${port}`, vrf && `VRF ${vrf}`, mtu && `MTU ${mtu}`]
    .filter(Boolean)
    .join(' · ')
}
