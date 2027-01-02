import { Fieldset, SimpleGrid } from '@mantine/core'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { blankVpnUser, vpnUsersToOps, type VpnUser } from '../../lib/vpnAuthForm'
import { fieldOf, type FormState } from '../../lib/formFields'
import { otpKeyError } from '../../lib/vpnFields'
import { compareStrings } from '../../lib/sortable'
import CheckField from '../CheckField'
import type { Column } from '../DataTable'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'

const nameColumn: Column<VpnUser> = {
  label: 'User name',
  render: (user) => user.name,
  compare: (a, b) => compareStrings(a.name, b.name),
  mono: true,
}
const passwordColumn: Column<VpnUser> = {
  label: 'Password',
  render: (user) => (user.isSet.password ? 'set' : 'none'),
}
const pppColumns: Column<VpnUser>[] = [
  { label: 'Address', render: (user) => fixedAddress(user) || 'from the pool', mono: true },
  {
    label: 'Speed limit',
    render: ({ uploadLimit, downloadLimit }) =>
      (uploadLimit || downloadLimit) && `${uploadLimit || '?'} up, ${downloadLimit || '?'} down (kbit/s)`,
  },
]
const otpColumn: Column<VpnUser> = {
  label: 'One-time codes',
  render: (user) => (user.isSet.otpKey ? 'set' : 'none'),
}

/** VyOS writes "no fixed address" as *. */
const fixedAddress = ({ staticIp }: VpnUser) => (staticIp === '*' ? '' : staticIp)

interface VpnUserListProps {
  area: string
  /** The full config path of the list. */
  path: string[]
  users: Queued<VpnUser>[]
  /** Which options a user has besides the password. */
  options: 'ppp' | 'otp'
  /** Whether VyOS rejects a user without it. */
  needsPassword: boolean
  /** What happens to those who are connected if the server restarts for a change of a user. Asks before a user is
   * deleted, disabled or enabled. */
  restartWarning?: string
  needsOtp?: boolean
}

/** The users that sign in with a password on the router. */
export default function VpnUserList({ area, path, users, options, needsPassword, needsOtp, restartWarning }: VpnUserListProps) {
  const isPpp = options === 'ppp'

  return (
    <EntryList
      title="Users"
      noun="user"
      area={area}
      rows={users}
      path={(name) => [...path, name]}
      columns={[nameColumn, passwordColumn, ...(isPpp ? pppColumns : [otpColumn])]}
      isDisabled={(user) => user.disabled}
      warning={() => restartWarning}
      disableWarning={() => restartWarning}
      enableWarning={() => restartWarning}
      form={(user, onClose) => (
        <EntryDrawer
          noun="user"
          area={area}
          nameLabel="User name"
          entry={user}
          blank={blankVpnUser()}
          rows={users}
          toOps={(before, after) => vpnUsersToOps(path, before ? [before] : [], [after])}
          onClose={onClose}
        >
          {(form) => (
            <>
              <UserPasswordField {...form} path={[...path, form.values.name.trim()]} required={needsPassword} />
              <CheckField label="Disabled" {...fieldOf(form)('disabled')} />
              {isPpp ? <PppFields {...form} /> : <OtpFields {...form} path={path} required={!!needsOtp} />}
            </>
          )}
        </EntryDrawer>
      )}
    />
  )
}

interface UserPasswordFieldProps extends FormState<VpnUser> {
  /** The full config path of the user. */
  path: string[]
  required: boolean
}

export function UserPasswordField({ values, update, submitted, path, required }: UserPasswordFieldProps) {
  const { password, isSet } = values
  return (
    <SecretField
      label="Password"
      required={required}
      placeholder={required ? undefined : 'none'}
      value={password}
      onChange={(value) => update('password', value)}
      isSet={isSet.password}
      path={[...path, 'password']}
      error={submitted && required && !isSet.password && !password?.trim() && 'Enter a password.'}
    />
  )
}

function PppFields(form: FormState<VpnUser>) {
  const field = fieldOf(form)
  const { uploadLimit, downloadLimit } = form.values

  function limitError(own: string, other: string) {
    if (form.submitted && !own.trim() && other.trim()) return 'VyOS needs both limits or none.'
    return numberError(own, 1, 10000000)
  }

  return (
    <>
      <TextField
        label="Fixed address"
        placeholder="from the pool"
        value={fixedAddress(form.values)}
        onChange={field('staticIp').onChange}
        error={ipAddressError(fixedAddress(form.values), 'IPv4')}
        hint="The user always gets this address."
      />
      <Fieldset legend="Speed limit">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Upload (kbit/s)"
            inputMode="numeric"
            placeholder="no limit"
            {...field('uploadLimit')}
            error={limitError(uploadLimit, downloadLimit)}
          />
          <TextField
            label="Download (kbit/s)"
            inputMode="numeric"
            placeholder="no limit"
            {...field('downloadLimit')}
            error={limitError(downloadLimit, uploadLimit)}
          />
        </SimpleGrid>
      </Fieldset>
    </>
  )
}

function OtpFields({ path, required, ...form }: FormState<VpnUser> & { path: string[]; required: boolean }) {
  const field = fieldOf(form)
  const { name, otpKey, otpLength, otpInterval, otpType, isSet } = form.values

  function keyError() {
    if (form.submitted && required && !isSet.otpKey && !otpKey?.trim()) return 'Enter a key.'
    return otpKeyError(otpKey)
  }

  return (
    <OptionalFieldset
      legend="One-time codes"
      empty={!required && !isSet.otpKey && !otpKey && !otpLength && !otpInterval && !otpType}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SecretField
          label="Key"
          required={required}
          placeholder={required ? undefined : 'none'}
          {...field('otpKey')}
          isSet={isSet.otpKey}
          path={[...path, name.trim(), 'otp', 'key']}
          error={keyError()}
          hint="The hexadecimal key that the app on the user's phone has too."
        />
        <SelectField
          label="New code"
          options={['hotp-time', 'hotp-event']}
          empty="Default (hotp-time)"
          {...field('otpType')}
          hint="hotp-time changes the code after some time, hotp-event after each use."
        />
        <TextField
          label="Digits"
          inputMode="numeric"
          placeholder="6"
          {...field('otpLength')}
          error={numberError(otpLength, 6, 8)}
        />
        <TextField
          label="Interval (seconds)"
          inputMode="numeric"
          placeholder="30"
          {...field('otpInterval')}
          error={numberError(otpInterval, 5, 86400)}
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}
