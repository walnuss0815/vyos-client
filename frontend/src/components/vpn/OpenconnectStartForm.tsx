import { Fieldset, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useOps } from '../../hooks/useOps'
import { USERS_NODE } from '../../lib/vpnAuthForm'
import { otpKeyError } from '../../lib/vpnFields'
import {
  blankOpenconnectStart,
  openconnectPath,
  openconnectStartToOps,
  type OpenconnectSettings,
} from '../../lib/vpnOpenconnectForm'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import SecretField from '../SecretField'
import { FirstRadiusServerFields, FirstUserFields } from './FirstLoginFields'
import { OpenconnectTlsFields, SignInModeField, SubnetField } from './OpenconnectSettingsForm'

/** What OpenConnect needs to be switched on. */
export default function OpenconnectStartForm({ onClose }: { onClose: () => void }) {
  const [initial] = useState(blankOpenconnectStart)
  const [values, setValues] = useState(initial)
  const { settings, user, radiusServer } = values
  const path = openconnectPath('authentication')
  const { ops, hasField } = useOps(
    () => openconnectStartToOps(values),
    (clean) => setValues((v) => clean(v)),
  )

  const update = <K extends keyof OpenconnectSettings>(key: K, value: OpenconnectSettings[K]) =>
    setValues((v) => ({ ...v, settings: { ...v.settings, [key]: value } }))

  return (
    <FormDrawer
      title="Switch on OpenConnect"
      dirty={JSON.stringify(values) !== JSON.stringify(initial)}
      onSubmit={() => queueChanges(ops, { kind: 'new', text: 'OpenConnect' })}
      onClose={onClose}
    >
      {(submitted) => {
        const form = { values: settings, update, submitted, hasField }
        return (
          <Stack gap="sm">
            <Fieldset legend="Authentication">
              <Stack gap="xs">
                <SignInModeField {...form} />
                {settings.localMode && (
                  <FirstUserFields
                    user={user}
                    onChange={(user) => setValues((v) => ({ ...v, user }))}
                    path={[...path, ...USERS_NODE]}
                    submitted={submitted}
                    hasField={hasField}
                    needsPassword={settings.localMode.includes('password')}
                  />
                )}
                {settings.localMode.includes('otp') && (
                  <SecretField
                    label="Key for one-time codes"
                    required
                    value={user.otpKey}
                    onChange={(otpKey) => setValues((v) => ({ ...v, user: { ...v.user, otpKey } }))}
                    isSet={false}
                    path={[...path, ...USERS_NODE, user.name.trim(), 'otp', 'key']}
                    error={otpKeyError(user.otpKey) ?? (submitted && !user.otpKey?.trim() && 'Enter a key.')}
                    hint="The hexadecimal key that the app on the user's phone has too."
                  />
                )}
                {settings.radius && (
                  <FirstRadiusServerFields
                    server={radiusServer}
                    onChange={(radiusServer) => setValues((v) => ({ ...v, radiusServer }))}
                    path={[...path, 'radius', 'server']}
                    submitted={submitted}
                    hasField={hasField}
                  />
                )}
              </Stack>
            </Fieldset>
            <OpenconnectTlsFields {...form} />
            <SubnetField {...form} />
            <Text size="xs" c="dimmed">
              You find all other settings and more users on the page afterwards, also before you commit.
            </Text>
          </Stack>
        )
      }}
    </FormDrawer>
  )
}
