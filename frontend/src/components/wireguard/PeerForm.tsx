import { Alert, Fieldset, Radio, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { descriptionError, domainError, ipAddressError, newNameError, numberError, prefixError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { isSameNetwork, networkOfAddress, nextFreeAddress } from '../../lib/tunnelAddresses'
import {
  blankWireguardPeer,
  deviceConfigText,
  peerOps,
  wireguardPath,
  type WireguardPeer,
} from '../../lib/wireguardForm'
import { createPresharedKey, wireguardKeyError, type KeyPair } from '../../lib/wireguardKeys'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import { NO_KEYS } from './WireguardFields'

const EVERYTHING = ['0.0.0.0/0', '::/0']

interface PeerFormProps {
  iface: { name: string; addresses: string[]; port: string; publicKey?: string }
  /** undefined = adding a new one. */
  peer?: Queued<WireguardPeer>
  /** All peers of the interface. */
  peers: Queued<WireguardPeer>[]
  /** For a new device. Missing if the browser can't create keys. */
  keys?: KeyPair
  /** How devices can reach the router, best guess first. */
  routerAddresses: string[]
  /** Shown if the peer can be the user's own device. */
  warning?: string
  /** One line in yellow instead, if it isn't known whether the peer can be the user's own device. */
  note?: string
  /** Gets the configuration for a new device, with its private key. */
  onDevice: (device: { name: string; config: string }) => void
  onClose: () => void
}

/** The drawer to add or edit a peer. It can create the keys of a new device:
 * only the public one is queued. */
export default function PeerForm({
  iface,
  peer,
  peers,
  keys,
  routerAddresses,
  warning,
  note,
  onDevice,
  onClose,
}: PeerFormProps) {
  const [initial] = useState(() => {
    const used = peers.flatMap(({ allowedIps }) => allowedIps)
    return {
      values: peer ?? blankWireguardPeer,
      device: {
        addresses: iface.addresses.flatMap((address) => nextFreeAddress(address, used) ?? []),
        everything: true,
        networks: iface.addresses.flatMap((address) => networkOfAddress(address) ?? []),
        endpoint: routerAddresses[0] ?? '',
        dns: [] as string[],
        keepalive: '',
        preshared: false,
      },
    }
  })
  const [values, setValues] = useState(initial.values)
  const [device, setDevice] = useState(initial.device)
  const [isDevice, setIsDevice] = useState(!peer && !!keys)

  const name = values.name.trim()
  const update = (changed: Partial<WireguardPeer>) => setValues((v) => ({ ...v, ...changed }))
  const updateDevice = (changed: Partial<typeof device>) => setDevice((d) => ({ ...d, ...changed }))
  const others = peers.filter((other) => other.name !== peer?.name && other.queued !== 'deleted')

  const allowedIps = isDevice ? device.addresses : values.allowedIps
  const taken = allowedIps.flatMap((address) => {
    const owner = others.find((other) => !other.disabled && other.allowedIps.some((ip) => isSameNetwork(ip, address)))
    return owner ? [`${address} already belongs to ${owner.name}.`] : []
  })

  function submit() {
    const presharedKey = isDevice && device.preshared ? createPresharedKey() : values.presharedKey
    const after = isDevice && keys ? { ...values, allowedIps, publicKey: keys.publicKey, presharedKey } : values
    queueChanges(peerOps(iface.name, peer, after), {
      kind: peer ? 'changed' : 'new',
      text: `WireGuard peer ${name} of ${iface.name}`,
    })
    if (!isDevice || !keys || !iface.publicKey) return
    onDevice({
      name,
      config: deviceConfigText({
        privateKey: keys.privateKey,
        addresses: device.addresses,
        dns: device.dns,
        publicKey: iface.publicKey,
        presharedKey: presharedKey ?? undefined,
        endpoint: device.endpoint.trim(),
        port: iface.port,
        networks: device.everything ? EVERYTHING : device.networks,
        keepalive: device.keepalive.trim(),
      }),
    })
  }

  function nameError() {
    if (/\s/.test(name)) return 'Leave out the spaces.'
    if (/['"]/.test(name)) return 'Leave out the quotes.'
    if (name.length > 100) return 'Enter at most 100 characters.'
    return newNameError(name, peers)
  }

  function publicKeyError(submitted: boolean) {
    const key = values.publicKey.trim()
    if (!key) return submitted && 'Enter the public key of the other side.'
    if (key === iface.publicKey) return 'This is the key of this router. Enter that of the other side.'
    const owner = others.find((other) => other.publicKey === key)
    return owner ? `${owner.name} already has this key.` : wireguardKeyError(key)
  }

  function routerAddressError(submitted: boolean) {
    if (!iface.port) return `Enter a port in the settings of ${iface.name} first, or the device doesn't know where to connect.`
    if (!iface.publicKey) return `The public key of ${iface.name} is not known. Check its private key, or try again later.`
    const address = device.endpoint.trim()
    if (!address) return submitted && 'Enter an address or a host name.'
    return hostError(address)
  }

  return (
    <FormDrawer
      title={peer ? `Edit peer ${peer.name} of ${iface.name}` : `Add peer to ${iface.name}`}
      dirty={peer ? peerOps(iface.name, peer, values).length > 0 : values !== initial.values || device !== initial.device}
      onSubmit={submit}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {warning && (
            <Alert color="red" py="xs">
              {warning}
            </Alert>
          )}
          {!warning && note && (
            <Alert role="note" color="yellow" py="xs">
              {note}
            </Alert>
          )}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Name"
              required={!peer}
              locked={!!peer}
              data-autofocus={peer ? undefined : true}
              placeholder="phone"
              value={values.name}
              onChange={(name) => update({ name })}
              error={!peer && (submitted || name) && nameError()}
            />
            <TextField
              label="Description"
              data-autofocus={peer ? true : undefined}
              value={values.description}
              onChange={(description) => update({ description })}
              error={descriptionError(values.description)}
            />
          </SimpleGrid>

          {!peer && (
            <Radio.Group
              size="xs"
              label="Key"
              value={isDevice ? 'device' : 'known'}
              onChange={(value) => setIsDevice(value === 'device')}
            >
              <Stack gap="xs" mt={4}>
                <Radio
                  size="xs"
                  value="device"
                  disabled={!keys}
                  label="This device has no key yet"
                  description={
                    keys
                      ? 'Creates one, and shows the configuration for the device as a QR code and a file.'
                      : `${NO_KEYS} Create the keys on the device instead, and enter its public key here.`
                  }
                />
                <Radio size="xs" value="known" label="I have the public key of the other side" />
              </Stack>
            </Radio.Group>
          )}

          {isDevice ? (
            <Fieldset legend="Device">
              <Stack gap="xs">
                <ListField
                  label="Addresses in the tunnel"
                  required
                  placeholder="10.10.0.2/32"
                  value={device.addresses}
                  onChange={(addresses) => updateDevice({ addresses })}
                  check={singleAddressError}
                  error={submitted && device.addresses.length === 0 && 'Enter an address.'}
                  hint={`Addresses from the network of ${iface.name} that only this device has.`}
                />
                <Radio.Group
                  size="xs"
                  label="Reachable through the tunnel"
                  value={device.everything ? 'everything' : 'networks'}
                  onChange={(value) => updateDevice({ everything: value === 'everything' })}
                >
                  <Stack gap="xs" mt={4}>
                    <Radio
                      size="xs"
                      value="everything"
                      label="Everything, also the internet"
                      description="For the internet, the source NAT rules of this router have to include the tunnel network."
                    />
                    <Radio size="xs" value="networks" label="Only these networks" />
                  </Stack>
                </Radio.Group>
                {!device.everything && (
                  <ListField
                    label="Networks"
                    required
                    placeholder="192.168.1.0/24"
                    value={device.networks}
                    onChange={(networks) => updateDevice({ networks })}
                    check={allowedIpError}
                    error={submitted && device.networks.length === 0 && 'Enter a network.'}
                  />
                )}
                <SuggestField
                  label="Address of this router"
                  required
                  placeholder="vpn.example.com"
                  suggestions={routerAddresses}
                  value={device.endpoint}
                  onChange={(endpoint) => updateDevice({ endpoint })}
                  error={routerAddressError(submitted)}
                  hint="How the device reaches this router from the internet: a host name or the public address."
                />
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <ListField
                    label="DNS servers"
                    placeholder="those of the device"
                    suggestions={iface.addresses.map((address) => address.split('/')[0])}
                    value={device.dns}
                    onChange={(dns) => updateDevice({ dns })}
                    check={ipAddressError}
                    hint="The device uses them while it is connected."
                  />
                  <TextField
                    label="Device keepalive (seconds)"
                    inputMode="numeric"
                    placeholder="off"
                    value={device.keepalive}
                    onChange={(keepalive) => updateDevice({ keepalive })}
                    error={numberError(device.keepalive, 1, 65535)}
                    hint="Only needed if others have to reach the device at any time. 25 is common, and uses some battery."
                  />
                </SimpleGrid>
                <CheckField
                  label="Also use a preshared key"
                  value={device.preshared}
                  onChange={(preshared) => updateDevice({ preshared })}
                  hint="A second secret, which protects recorded traffic against future quantum computers."
                />
              </Stack>
            </Fieldset>
          ) : (
            <>
              <TextField
                label="Public key"
                required
                value={values.publicKey}
                onChange={(publicKey) => update({ publicKey })}
                error={publicKeyError(submitted)}
                hint="Of the other side."
              />
              <ListField
                label="Allowed addresses"
                required
                placeholder="10.10.0.2/32"
                value={values.allowedIps}
                onChange={(allowedIps) => update({ allowedIps })}
                check={allowedIpError}
                error={submitted && values.allowedIps.length === 0 && 'Enter an address or a network.'}
                hint={`What is behind this peer: its own address in the tunnel and its networks, or 0.0.0.0/0 for the internet. Networks also need a static route through ${iface.name}.`}
              />
              <SecretField
                label="Preshared key"
                placeholder="none"
                value={values.presharedKey}
                onChange={(presharedKey) => update({ presharedKey })}
                isSet={values.isSet.presharedKey}
                path={wireguardPath(iface.name, 'peer', name, 'preshared-key')}
                error={wireguardKeyError(values.presharedKey ?? '')}
                hint="An additional secret. Both sides need the same one."
              />
            </>
          )}

          {taken.length > 0 && (
            <Alert color="yellow" py="xs">
              {taken.join(' ')} Only one of the peers gets the traffic for it.
            </Alert>
          )}

          <OptionalFieldset
            legend="Connect from this router"
            empty={!values.endpoint && !values.port && !values.keepalive}
          >
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Address of the peer"
                placeholder="branch.example.com"
                value={values.endpoint}
                onChange={(endpoint) => update({ endpoint })}
                error={
                  hostError(values.endpoint) ?? (submitted && values.port && !values.endpoint.trim() && 'Enter an address.')
                }
                hint="Only for peers with a fixed address or name. Others connect by themselves."
              />
              <TextField
                label="Port of the peer"
                inputMode="numeric"
                placeholder="51820"
                value={values.port}
                onChange={(port) => update({ port })}
                error={
                  numberError(values.port, 1, 65535) ??
                  (submitted && values.endpoint.trim() && !values.port.trim() && 'Enter a port.')
                }
              />
              <TextField
                label="Keepalive (seconds)"
                inputMode="numeric"
                placeholder="off"
                value={values.keepalive}
                onChange={(keepalive) => update({ keepalive })}
                error={numberError(values.keepalive, 1, 65535)}
                hint="Keeps the connection open without traffic. 25 is common if this router is behind NAT."
              />
            </SimpleGrid>
          </OptionalFieldset>
          <CheckField label="Disabled" value={values.disabled} onChange={(disabled) => update({ disabled })} />
        </Stack>
      )}
    </FormDrawer>
  )
}

const allowedIpError = (input: string) => prefixError(input, input.includes(':'))

function singleAddressError(input: string) {
  const isSingle = input.endsWith(input.includes(':') ? '/128' : '/32')
  if (!isSingle || allowedIpError(input)) return 'Enter a single address like 10.10.0.2/32 or fd00::2/128.'
}

function hostError(input: string) {
  const host = input.trim()
  const isAddress = !ipAddressError(host.replace(/%.*/, ''))
  return isAddress ? undefined : domainError(host)
}
