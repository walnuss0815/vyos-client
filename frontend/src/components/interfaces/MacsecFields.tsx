import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { useOtherInterfaces } from '../../hooks/useOtherInterfaces'
import { macError, numberError } from '../../lib/fieldChecks'
import {
  KEY_DIGITS,
  keyNameError,
  macsecFormat,
  macsecKeyError,
  replayWindowError,
  willHaveKey,
  type MacsecPeer,
  type MacsecValues,
} from '../../lib/macsecForm'
import { interfacePath } from '../../lib/interfaceParse'
import { randomHex } from '../../lib/randomKeys'
import { sourceUserError } from '../../lib/overlayForm'
import { sourceError } from '../../lib/pppoeForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import GenerateButton from '../GenerateButton'
import GeneratedSecretField from '../GeneratedSecretField'
import InterfaceField from '../InterfaceField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import DhcpClientFields from './DhcpClientFields'
import type { TypeFieldsProps } from './InterfaceForm'
import InterfaceOptionFields from './InterfaceOptionFields'
import { typeFields } from './typeFields'

type Props = TypeFieldsProps<MacsecValues>

const CIPHERS = { 'gcm-aes-256': 'AES-256, keys with 64 digits', 'gcm-aes-128': 'AES-128, keys with 32 digits' }

/** The interface below and the keys. */
export function MacsecFields(props: Props) {
  const { name, values, update, submitted } = props
  const { sourceInterface, cipher, encrypt, keys, isSet } = values
  // The keys on the router are for this one.
  const [wasCipher] = useState(cipher)
  const { tree } = useOtherInterfaces('macsec', macsecFormat, name)
  const security = [...interfacePath('macsec', name), 'security']

  const keyError = (key: MacsecValues['mkaKey'], isSet: boolean) =>
    macsecKeyError(key, isSet, cipher, wasCipher) ??
    (submitted && encrypt && !willHaveKey(key, isSet) ? 'Enter a key.' : undefined)
  const field = typeFields(
    props,
    {
      sourceInterface:
        sourceError(sourceInterface, tree) ?? sourceUserError(sourceInterface, name, tree, ['macsec', 'pseudo-ethernet']),
      keyName: keyNameError(values.keyName),
    },
    {
      sourceInterface: sourceInterface.trim() ? undefined : 'Enter an interface.',
      cipher: cipher ? undefined : 'Choose a cipher.',
      keyName: encrypt && !values.keyName.trim() ? 'Enter a name.' : undefined,
    },
  )
  const digits = KEY_DIGITS[cipher] ?? 64
  const keyHint = `${digits} hexadecimal digits.`
  const staticKeyHint = `${keyHint} "openssl rand -hex ${digits / 2}" makes such a key.`

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <InterfaceField
          label="Interface"
          required
          placeholder="eth1"
          {...field('sourceInterface')}
          hint="The port or VLAN whose cable or LAN gets encrypted. Everything that is sent through the MACsec interface leaves here."
        />
        <SelectField
          label="Cipher"
          required
          options={Object.keys(CIPHERS)}
          labels={CIPHERS}
          empty="Choose a cipher"
          {...field('cipher')}
          hint="The same on all devices."
        />
      </SimpleGrid>
      <div>
        <CheckField label="Encrypt" {...field('encrypt')} hint="Otherwise, MACsec only notices changed packets." />
        {!encrypt && (
          <Alert color="yellow" py="xs" mt="xs">
            {keys === 'mka'
              ? "Without encryption, VyOS doesn't use the keys below, and nothing gets through."
              : 'Everyone on the cable or in the LAN can read the traffic.'}
          </Alert>
        )}
      </div>
      <SelectField
        label="Keys"
        options={['static']}
        labels={{ static: 'Fixed keys for each device' }}
        empty="Devices agree on them (MKA)"
        value={keys === 'static' ? 'static' : ''}
        onChange={(choice) => update({ keys: choice === 'static' ? 'static' : 'mka' })}
        hint="With MKA, all devices have one key in common, and use it to agree on new ones all the time. Fixed keys never change: only use them if the other side has no MKA."
      />
      {keys === 'mka' ? (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <div>
            <TextField
              label="Key name (CKN)"
              required={encrypt}
              placeholder="01"
              {...field('keyName')}
              hint="Hexadecimal digits. The same on all devices. No secret: the devices send it unencrypted."
            />
            <GenerateButton
              target="Key name (CKN)"
              exists={!!values.keyName.trim()}
              onGenerate={() => update({ keyName: randomHex(32) })}
            />
          </div>
          <GeneratedSecretField
            label="Key (CAK)"
            generate={() => randomHex(digits / 2)}
            required={encrypt}
            {...field('mkaKey')}
            error={keyError(values.mkaKey, isSet.mkaKey)}
            isSet={isSet.mkaKey}
            path={[...security, 'mka', 'cak']}
            hint={`The same on all devices. ${keyHint}`}
          />
        </SimpleGrid>
      ) : (
        <>
          <SecretField
            label="Own key"
            required
            {...field('staticKey')}
            error={keyError(values.staticKey, isSet.staticKey)}
            isSet={isSet.staticKey}
            path={[...security, 'static', 'key']}
            hint={`For what this router sends. The other devices enter it as the key of this one. ${staticKeyHint}`}
          />
          <EntriesField
            legend="Other devices"
            entryName="device"
            entries={values.peers}
            onChange={(peers) => update({ peers })}
            blank={(): MacsecPeer => ({ name: '', mac: '', key: undefined, disabled: false, isSet: { key: false } })}
            error={submitted && values.peers.length === 0 && 'Add at least one device.'}
          >
            {(peer, change, isNew) => (
              <Stack gap="xs">
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <EntryNameField
                    names={values.peers.map(({ name }) => name)}
                    value={peer.name}
                    onChange={(name) => change({ name })}
                    isNew={isNew}
                    submitted={submitted}
                    placeholder="switch"
                    check={(name) => (/\s/.test(name) ? 'Leave out the spaces.' : undefined)}
                  />
                  <TextField
                    label="MAC address"
                    required={!peer.disabled}
                    placeholder="00:53:00:12:34:56"
                    value={peer.mac}
                    onChange={(mac) => change({ mac })}
                    error={macError(peer.mac) ?? (submitted && !peer.disabled && !peer.mac.trim() && 'Enter an address.')}
                    hint="Of the port at the other end."
                  />
                </SimpleGrid>
                <SecretField
                  label="Its key"
                  required
                  value={peer.key}
                  onChange={(key) => change({ key })}
                  error={keyError(peer.key, peer.isSet.key)}
                  isSet={peer.isSet.key}
                  path={[...security, 'static', 'peer', peer.name.trim(), 'key']}
                  hint="The own key of that device."
                />
                <CheckField label="Disabled" value={peer.disabled} onChange={(disabled) => change({ disabled })} />
              </Stack>
            )}
          </EntriesField>
        </>
      )}
    </>
  )
}

export function MacsecOptions(props: Props) {
  const { name, values, update, submitted, hasField } = props
  const { replayWindow, priority, keys } = values
  const field = typeFields(props, {
    replayWindow: replayWindowError(replayWindow),
    priority: numberError(priority, 0, 255),
  })
  return (
    <>
      <OptionalFieldset legend="Other MACsec options" empty={!replayWindow && !(priority && keys === 'mka')}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Replay window (packets)"
            inputMode="numeric"
            placeholder="no check"
            {...field('replayWindow')}
            hint="Drops packets that someone has recorded and sends again. The number says how far packets can be out of order, and 0 is the strictest. Only works with MKA."
          />
          {keys === 'mka' && (
            <TextField
              label="Priority"
              inputMode="numeric"
              placeholder="255"
              {...field('priority')}
              hint="The device with the lowest number makes the keys."
            />
          )}
        </SimpleGrid>
      </OptionalFieldset>
      <DhcpClientFields values={values} update={update} hasField={hasField} submitted={submitted} />
      <InterfaceOptionFields name={name} values={values} update={update} hasField={hasField} without={['noLinkDetect']} />
    </>
  )
}
