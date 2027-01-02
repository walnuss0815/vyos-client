import { Alert, Button, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useRouterPublicKeys, usePublicKeys } from '../../hooks/usePublicKeys'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useWireguardStates } from '../../hooks/useWireguardStates'
import { numberError } from '../../lib/fieldChecks'
import { keptEntries } from '../../lib/formFields'
import { parseInterfaces } from '../../lib/interfaceParse'
import { wireguardFormat, wireguardPath, type WireguardValues } from '../../lib/wireguardForm'
import { createKeyPair, wireguardKeyError } from '../../lib/wireguardKeys'
import CheckField from '../CheckField'
import InterfaceOptionFields from '../interfaces/InterfaceOptionFields'
import type { TypeFieldsProps } from '../interfaces/InterfaceForm'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import TextField from '../TextField'

/** The key and the port of a WireGuard interface. */
export function WireguardFields({ name, isNew, values, update, submitted }: TypeFieldsProps<WireguardValues>) {
  const { rows } = useQueuedConfig('interfaces')
  const states = useWireguardStates()
  const savedPublicKey = useRouterPublicKeys([name], states.publicKeyOf)(name)
  const derive = usePublicKeys([values.privateKey])
  const [failed, setFailed] = useState(false)
  const { port, privateKey } = values

  const others = keptEntries(
    rows(
      (tree) => parseInterfaces(tree, 'wireguard', wireguardFormat.parse),
      (iface) => wireguardPath(iface.name),
    ),
  )
  const sameport = port.trim() && others.find((other) => other.name !== name && other.port === port.trim())
  const publicKey = privateKey ? derive(privateKey) : isNew ? undefined : savedPublicKey

  async function createKey() {
    try {
      const keys = await createKeyPair()
      setFailed(false)
      update({ privateKey: keys.privateKey })
    } catch {
      setFailed(true)
    }
  }

  return (
    <>
      <div>
        <SecretField
          label="Private key"
          required
          value={privateKey}
          onChange={(privateKey) => update({ privateKey })}
          isSet={values.isSet.privateKey}
          path={wireguardPath(name, 'private-key')}
          error={
            wireguardKeyError(privateKey ?? '') ??
            (submitted && !privateKey && !values.isSet.privateKey && 'Create a key, or enter one.')
          }
          hint="The other sides only need the public key that belongs to it."
        />
        <Button variant="default" size="compact-xs" mt={4} onClick={() => void createKey()}>
          Create a new key
        </Button>
        {publicKey && (
          <Text size="xs" c="dimmed" mt={4} style={{ overflowWrap: 'anywhere' }}>
            Public key:{' '}
            <Text span inherit ff="monospace">
              {publicKey}
            </Text>
          </Text>
        )}
      </div>
      {failed && (
        <Alert color="yellow" py="xs">
          {NO_KEYS} Enter a private key from another program instead.
        </Alert>
      )}
      {values.isSet.privateKey && privateKey && (
        <Alert color="yellow" py="xs">
          No peer can connect with the old key anymore. Each one needs the new public key of this router.
        </Alert>
      )}
      <TextField
        label="Port"
        inputMode="numeric"
        placeholder="random"
        value={port}
        onChange={(port) => update({ port })}
        error={numberError(port, 1, 65535) ?? (sameport && `${sameport.name} already uses this port.`)}
        hint="Peers can only connect if the firewall lets this UDP port in."
      />
    </>
  )
}

export const NO_KEYS = "This browser can't create keys, because it is too old or the page was opened without HTTPS."

/** The less common options of a WireGuard interface. */
export function WireguardOptions({ name, values, update, hasField }: TypeFieldsProps<WireguardValues>) {
  const { fwmark, maxDnsRetry, perClientThread } = values
  return (
    <>
      <InterfaceOptionFields name={name} values={values} update={update} hasField={hasField} without={['interfaceId', 'noLinkDetect']} />
      <OptionalFieldset legend="WireGuard options" empty={!fwmark && !maxDnsRetry && !perClientThread}>
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Firewall mark"
              inputMode="numeric"
              placeholder="none"
              value={fwmark}
              onChange={(fwmark) => update({ fwmark })}
              error={numberError(fwmark, 0, 4294967295)}
              hint="A number on the encrypted packets of the tunnel, for example to choose another route for them."
            />
            <TextField
              label="Tries to find a host name"
              inputMode="numeric"
              placeholder="3"
              value={maxDnsRetry}
              onChange={(maxDnsRetry) => update({ maxDnsRetry })}
              error={numberError(maxDnsRetry, 1, 15)}
              hint="For peers that this router reaches by their name."
            />
          </SimpleGrid>
          <CheckField
            label="Spread the work over all CPU cores"
            value={perClientThread}
            onChange={(perClientThread) => update({ perClientThread })}
            hint="Can be faster with many peers. Uses a thread for each one."
          />
        </Stack>
      </OptionalFieldset>
    </>
  )
}
