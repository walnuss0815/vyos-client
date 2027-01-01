import { Alert, Button, Code, Group, SimpleGrid, Stack, Text } from '@mantine/core'
import { useEffect, useState } from 'react'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import { canCheckOtp, isOtpCode, newOtpSecret, otpAuthUrl } from '../../lib/otp'
import type { SystemUserFormValues } from '../../lib/systemUserForm'
import { useSessionStore } from '../../store/session'
import OptionalFieldset from '../OptionalFieldset'
import QrCode from '../QrCode'
import TextField from '../TextField'

interface OtpFieldsProps extends FormState<SystemUserFormValues> {
  /** The name of the user. */
  user: string
  /** Whether there will be a secret after the commit. */
  isSet: boolean
}

/** The second factor of a user. The secret is created here and shown once. It
 * can only be queued after a right code, so that nobody is locked out by a
 * secret that no app knows. */
export default function OtpFields({ user, isSet, values, update, submitted, hasField }: OtpFieldsProps) {
  const { otpKey, otpWindow, otpRateLimit, otpRateTime } = values
  const field = fieldOf({ values, update, hasField })
  // With its own login, the app never asks for the code.
  const staticLogin = useSessionStore((s) => s.staticLogin)
  const hasOptions = [otpWindow, otpRateLimit, otpRateTime].some((value) => value !== '')
  const isUsed = otpKey ? true : isSet && otpKey === undefined

  return (
    <OptionalFieldset legend="One-time code" empty={!isSet && !otpKey && !hasOptions}>
      <Stack gap="xs">
        {otpKey ? (
          <OtpSetup
            key={otpKey}
            user={user}
            secret={otpKey}
            submitted={submitted}
            onCancel={() => update('otpKey', undefined)}
          />
        ) : (
          <Group gap="xs">
            <Text size="sm">{otpKey === null ? 'Will be removed.' : isSet ? 'Set up.' : 'Not set up.'}</Text>
            {otpKey === null ? (
              <Button variant="default" size="compact-xs" onClick={() => update('otpKey', undefined)}>
                Keep one-time code
              </Button>
            ) : (
              <Button
                variant="default"
                size="compact-xs"
                disabled={!canCheckOtp()}
                onClick={() => update('otpKey', newOtpSecret())}
              >
                {isSet ? 'Replace one-time code' : 'Set up one-time code'}
              </Button>
            )}
            {isSet && otpKey === undefined && (
              <Button variant="subtle" size="compact-xs" onClick={() => update('otpKey', null)}>
                Remove one-time code
              </Button>
            )}
          </Group>
        )}
        {!canCheckOtp() && (
          <Alert color="yellow" py="xs">
            Your browser can only set this up on a page that was opened with https://.
          </Alert>
        )}
        {isUsed && (
          <Alert color="yellow" py="xs">
            SSH and the console ask for the code in the same line as the password: type it right behind the password,
            without a space. {!staticLogin && 'This app asks for it after the password. '}Only a login with an SSH key
            needs no code. The clock of the router has to be right, or no code is accepted. If the phone is lost,
            another user can remove the code, or you over SSH with a key.
          </Alert>
        )}
        {(isUsed || hasOptions) && (
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <TextField
              label="Valid codes"
              inputMode="numeric"
              placeholder="3"
              {...field('otpWindow')}
              error={numberError(otpWindow, 1, 21)}
              hint="How many codes are accepted at the same time, for clocks that differ. With 3, also the one before and after."
            />
            <TextField
              label="Attempts"
              inputMode="numeric"
              placeholder="3"
              {...field('otpRateLimit')}
              error={numberError(otpRateLimit, 1, 10)}
              hint={`How many logins over SSH and the console are possible in the time next to it.${staticLogin ? '' : ' This app has its own limit for failed logins.'}`}
            />
            <TextField
              label="Within (seconds)"
              inputMode="numeric"
              placeholder="30"
              {...field('otpRateTime')}
              error={numberError(otpRateTime, 15, 600)}
            />
          </SimpleGrid>
        )}
      </Stack>
    </OptionalFieldset>
  )
}

interface OtpSetupProps {
  user: string
  secret: string
  submitted: boolean
  onCancel: () => void
}

function OtpSetup({ user, secret, submitted, onCancel }: OtpSetupProps) {
  const host = useSystemInfo().data?.hostname || 'VyOS'
  const [input, setInput] = useState('')
  const [checked, setChecked] = useState<{ code: string; isRight: boolean }>()
  const code = input.replaceAll(/\s/g, '')

  useEffect(() => {
    let isCurrent = true
    if (/^\d{6}$/.test(code)) {
      void isOtpCode(secret, code).then((isRight) => {
        if (isCurrent) setChecked({ code, isRight })
      })
    }
    return () => {
      isCurrent = false
    }
  }, [secret, code])

  const result = checked?.code === code ? checked : undefined

  function codeError() {
    if (result?.isRight) return
    if (result) return 'This code is wrong. Enter the one that the app shows now, and check the clock of your phone.'
    return submitted && 'Enter the code that the app shows now.'
  }

  return (
    <>
      <Text size="sm">
        Scan this with an authenticator app. It is only shown now, and works for logins after the commit.
      </Text>
      <Group align="flex-start" gap="md">
        <div className="w-44">
          <QrCode text={otpAuthUrl(secret, user || 'user', host)} label="QR code for the authenticator app" />
        </div>
        <Stack gap="xs" className="min-w-0 flex-1 basis-48">
          <div>
            <Text size="xs" c="dimmed">
              Or enter this key in the app
            </Text>
            <Code className="break-all">{secret}</Code>
          </div>
          <TextField
            label="Code from the app"
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            value={input}
            onChange={setInput}
            error={codeError()}
          />
          {result?.isRight && (
            <Text size="xs" role="status">
              The code is right.
            </Text>
          )}
          <Button variant="default" size="compact-xs" className="self-start" onClick={onCancel}>
            Cancel setup
          </Button>
        </Stack>
      </Group>
    </>
  )
}
