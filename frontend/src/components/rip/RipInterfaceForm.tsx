import { Alert, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import type { Queued } from '../../lib/queuedRows'
import {
  blankRipInterface,
  changesRipPassword,
  RIP_NAMES,
  ripInterfaceToOps,
  ripPasswordError,
  ripPath,
  type RipInterface,
  type RipVersion,
} from '../../lib/ripForm'
import EntriesField from '../EntriesField'
import EntryDrawer from '../EntryDrawer'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'

interface RipInterfaceFormProps {
  version: RipVersion
  iface?: Queued<RipInterface>
  interfaces: Queued<RipInterface>[]
  onClose: () => void
}

export default function RipInterfaceForm({ version, iface, interfaces, onClose }: RipInterfaceFormProps) {
  const name = RIP_NAMES[version]
  const interfaceNames = useInterfaceNames()

  return (
    <EntryDrawer
      noun="interface"
      area={name}
      entry={iface}
      blank={blankRipInterface()}
      rows={interfaces}
      toOps={(before, after) => ripInterfaceToOps(version, before, after)}
      nameLabel="Interface"
      namePlaceholder="eth1"
      nameHint={`Not one in a VRF: ${name} of VyOS only runs outside of them.`}
      nameSuggestions={interfaceNames}
      onClose={onClose}
    >
      {(form) => {
        const field = fieldOf(form)
        return (
          <>
            {version === 'rip' && <Authentication {...form} iface={iface} />}
            <SelectField
              label="Split horizon"
              options={['poison-reverse', 'disable']}
              labels={{ 'poison-reverse': 'On, with poison reverse', disable: 'Off' }}
              empty="On"
              {...field('splitHorizon')}
              hint="Doesn't announce a route back to where it came from, which prevents loops. Poison reverse announces it there as unreachable, so that loops end faster. Off is for networks whose routers don't all hear each other."
            />
            {iface?.splitHorizon === 'poison-reverse' && !form.values.splitHorizon && (
              <Alert color="yellow" py="xs">
                Some versions of VyOS switch split horizon off here at first. The next commit that changes a routing
                protocol switches it on.
              </Alert>
            )}
            {version === 'rip' && (
              <SimpleGrid cols={2} spacing="xs">
                <SelectField label="Send version" options={['1', '2']} empty="As in the settings" {...field('sendVersion')} />
                <SelectField
                  label="Receive version"
                  options={['1', '2']}
                  empty="As in the settings"
                  {...field('receiveVersion')}
                />
              </SimpleGrid>
            )}
          </>
        )
      }}
    </EntryDrawer>
  )
}

function Authentication({ iface, ...form }: FormState<RipInterface> & { iface?: Queued<RipInterface> }) {
  const { values, submitted } = form
  const field = fieldOf(form)
  const path = ripPath('rip', 'interface', values.name.trim(), 'authentication')
  const hasPassword = !!iface?.hasPassword

  function idError(id: string, index: number) {
    if (!id.trim()) return submitted && 'Enter a number.'
    if (values.keys.findIndex((key) => key.id.trim() === id.trim()) !== index) return `Key ${id.trim()} exists already.`
    return numberError(id, 1, 255)
  }

  return (
    <Fieldset legend="Authentication">
      <Stack gap="xs">
        <SelectField
          label="Method"
          options={['md5', 'plaintext-password']}
          labels={{ md5: 'MD5 keys', 'plaintext-password': 'Password, not encrypted' }}
          empty="None"
          {...field('authentication')}
          hint="Has to be the same on all routers of the network. Without it, every device there can announce routes. RIP version 1 has none."
        />
        {values.authentication === 'plaintext-password' && (
          <SecretField
            label="Password"
            required
            {...field('password')}
            isSet={hasPassword}
            path={[...path, 'plaintext-password']}
            error={
              ripPasswordError(values.password) ??
              (submitted && !values.password && !hasPassword && 'Enter a password.')
            }
            hint="Up to 16 characters. Devices in the network can read it."
          />
        )}
        {values.authentication === 'md5' && (
          <EntriesField
            legend="Keys"
            entryName="key"
            entries={values.keys}
            onChange={(keys) => form.update('keys', keys)}
            blank={() => ({ id: nextId(values.keys), key: undefined })}
            error={submitted && values.keys.length === 0 && 'Add at least one key.'}
          >
            {(key, change, isNew) => {
              const isSet = !isNew && !!iface?.keys.some(({ id }) => id === key.id)
              return (
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Key ID"
                    inputMode="numeric"
                    disabled={!isNew}
                    value={key.id}
                    onChange={(id) => change({ id })}
                    error={idError(key.id, values.keys.indexOf(key))}
                    hint="The same key needs the same ID on all routers."
                  />
                  <SecretField
                    label="Key"
                    required
                    value={key.key}
                    onChange={(value) => change({ key: value })}
                    isSet={isSet}
                    path={[...path, 'md5', key.id, 'password']}
                    error={
                      ripPasswordError(key.key) ?? (submitted && !key.key && !isSet && 'Enter a key, or remove the entry.')
                    }
                    hint="Up to 16 characters."
                  />
                </SimpleGrid>
              )
            }}
          </EntriesField>
        )}
        {iface && iface.queued !== 'new' && changesRipPassword(iface, values) && (
          <Alert color="yellow" py="xs">
            The neighbors on {iface.name} are lost until they have the same settings, and with them their routes. If you
            reach this app through them, change the other side first.
          </Alert>
        )}
      </Stack>
    </Fieldset>
  )
}

function nextId(keys: { id: string }[]): string {
  let id = 1
  while (keys.some((key) => Number(key.id) === id)) id++
  return String(id)
}
