import { Alert, Badge, Button, Checkbox, Group, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import DisableAction from '../../components/DisableAction'
import EntriesField from '../../components/EntriesField'
import FormDrawer from '../../components/FormDrawer'
import ListField from '../../components/ListField'
import OptionalFieldset from '../../components/OptionalFieldset'
import OtpFields from '../../components/system/OtpFields'
import InfoTooltip from '../../components/InfoTooltip'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import SecretField from '../../components/SecretField'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import { useOps } from '../../hooks/useOps'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import type { Queued } from '../../lib/queuedRows'
import { keptEntries, missingError } from '../../lib/formFields'
import { compareStrings } from '../../lib/sortable'
import { operatorGroupPath, parseOperatorGroups } from '../../lib/systemLoginForm'
import { parseUsers, userPath } from '../../lib/systemParse'
import { SSH_KEY_TYPES, type SystemUser } from '../../lib/systemTypes'
import {
  blankUserFormValues,
  homeDirectoryError,
  loginNameError,
  userFormToOps,
  userToFormValues,
  type PublicKeyFormValues,
  type SystemUserFormValues,
} from '../../lib/systemUserForm'
import { queueChanges } from '../../store/pendingChanges'
import { useSessionStore } from '../../store/session'

const canUsePassword = (user: SystemUser) => user.hasPassword || user.hasPlaintextPassword

const columns: Column<SystemUser>[] = [
  { label: 'Name', render: (user) => user.username, compare: (a, b) => compareStrings(a.username, b.username), mono: true },
  { label: 'Full name', render: (user) => user.fullName },
  { label: 'Password', render: (user) => (canUsePassword(user) ? 'set' : 'none') },
  {
    label: 'SSH keys',
    render: (user) => user.publicKeys.map((key) => key.identifier).join(', ') || 'none',
    mono: true,
  },
]

export default function UsersPage() {
  const { rows, loaded, isError } = useQueuedConfig('system')
  const users = rows(parseUsers, (user) => userPath(user.username))
  const groups = keptEntries(rows(parseOperatorGroups, (group) => operatorGroupPath(group.name)))
  const staticLogin = useSessionStore((s) => s.staticLogin)
  const ownName = useSessionStore((s) => (s.staticLogin ? null : s.user))
  const [form, setForm] = useState<{ user?: Queued<SystemUser> }>()

  const addButton = <Button onClick={() => setForm({})}>Add user</Button>

  return (
    <>
      <AreaAction>{addButton}</AreaAction>

      <LoadState loaded={loaded} isError={isError} error="Failed to load system configuration.">
        <Stack gap="md">
          {!staticLogin && (
            <Alert color="yellow" py="xs">
              These are also the logins for this app. If your own user is deleted, disabled or loses its password, you
              are locked out. Use Safe apply for such a change, and check in another browser that you can still sign in
              before you keep it.
            </Alert>
          )}
          <DataTable
            rows={users}
            rowKey={(user) => user.username}
            columns={columns}
            badges={(user) => (
              <>
                {user.username === ownName && <Badge>You</Badge>}
                {user.disabled && <Badge color="gray">Disabled</Badge>}
                {user.hasOtpKey && <Badge color="gray">One-time code</Badge>}
                {user.operatorGroups.length > 0 && <Badge color="gray">Operator</Badge>}
              </>
            )}
            actions={(user) => {
              const target = `user ${user.username}`
              return (
                <>
                  {user.queued !== 'deleted' && (
                    <RowAction kind="edit" target={target} onClick={() => setForm({ user })} />
                  )}
                  <DisableAction
                    row={user}
                    path={userPath(user.username)}
                    target={target}
                    warning={user.username === ownName ? OWN_DISABLED : undefined}
                  />
                  <DeleteAction
                    row={user}
                    path={userPath(user.username)}
                    target={target}
                    warning={
                      user.username === ownName
                        ? "This is your own user. After the commit, you can't sign in with it any more, neither to this app nor over SSH."
                        : undefined
                    }
                  />
                </>
              )
            }}
            empty="No users yet."
            emptyAction={addButton}
          />
        </Stack>
      </LoadState>

      {form && (
        <UserForm
          user={form.user}
          users={users}
          groups={groups.map((group) => group.name)}
          isOwn={form.user !== undefined && form.user.username === ownName}
          onClose={() => setForm(undefined)}
        />
      )}
    </>
  )
}

const OWN_DISABLED =
  "This is your own user. Once it is disabled, you can't sign in any more, neither to this app nor over SSH."

/** What a change to one's own user means for the next login. */
function ownUserWarning({ disabled, password, operatorGroups }: SystemUserFormValues, wasDisabled: boolean) {
  if (operatorGroups.length > 0) {
    return "This is your own user. As an operator, you can't sign in to this app any more."
  }
  if (disabled && !wasDisabled) {
    return OWN_DISABLED
  }
  if (password === null) {
    return "This is your own user. Without a password, you can't sign in to this app any more, and over SSH only with a key."
  }
  if (password) return 'This is your own user. After the commit, you can only sign in with the new password.'
}

interface UserFormProps {
  /** undefined = adding a new user. */
  user?: Queued<SystemUser>
  users: Queued<SystemUser>[]
  /** The names of the operator groups. */
  groups: string[]
  isOwn: boolean
  onClose: () => void
}

function UserForm({ user, users, groups, isOwn, onClose }: UserFormProps) {
  const [nameInput, setNameInput] = useState(user?.username ?? '')
  const [values, setValues] = useState(user ? userToFormValues(user) : blankUserFormValues())

  const name = nameInput.trim()
  const { ops, hasField } = useOps(
    () => userFormToOps(name, user, values),
    (clean) => setValues((v) => clean(v, user && userToFormValues(user))),
  )
  const warning = isOwn && ownUserWarning(values, !!user?.disabled)

  function update<K extends keyof SystemUserFormValues>(key: K, value: SystemUserFormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }))
  }

  function nameError() {
    if (!name) return 'Enter a name.'
    if (loginNameError(name)) return loginNameError(name)
    const existing = users.find((other) => other.username === name)
    if (existing?.queued === 'deleted') return `Commit the deletion of ${name} before you add it again.`
    if (existing) return `${name} already exists. Enter another one.`
  }

  return (
    <FormDrawer
      title={user ? `Edit user ${name}` : 'Add user'}
      dirty={user ? ops.length > 0 : name !== '' || values.publicKeys.length > 0 || ops[0].path.length > 4}
      onSubmit={() => queueChanges(ops, { kind: user ? 'changed' : 'new', text: `user ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {warning && <Alert color="red">{warning}</Alert>}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Name"
              required={!user}
              data-autofocus={user ? undefined : true}
              locked={!!user}
              value={nameInput}
              onChange={setNameInput}
              error={!user && (submitted || name) && nameError()}
            />
            <TextField
              label="Full name"
              data-autofocus={user ? true : undefined}
              value={values.fullName}
              onChange={(value) => update('fullName', value)}
              error={values.fullName.includes(':') && 'Leave out the colon (:).'}
            />
          </SimpleGrid>
          <SecretField
            label="Password"
            placeholder="none"
            value={values.password}
            onChange={(value) => update('password', value)}
            isSet={!!user && canUsePassword(user)}
            path={userPath(name, 'authentication', 'plaintext-password')}
            hint="VyOS only stores a hash of it. Without a password, the user can sign in over SSH with a key, but not to this app."
          />
          <Group gap={4}>
            <Checkbox
              label="Disable this user"
              checked={values.disabled}
              onChange={(e) => update('disabled', e.target.checked)}
            />
            <InfoTooltip text="Blocks the login, but keeps the settings." />
          </Group>
          <EntriesField
            legend="SSH keys"
            entryName="SSH key"
            entries={values.publicKeys}
            onChange={(value) => update('publicKeys', value)}
            blank={() => ({ identifier: '', type: 'ssh-ed25519', key: '', options: '' })}
          >
            {(key, updateKey, isNew) => (
              <PublicKeyFields
                value={key}
                onChange={updateKey}
                isNew={isNew}
                submitted={submitted}
                isTwice={values.publicKeys.filter((k) => k.identifier.trim() === key.identifier.trim()).length > 1}
              />
            )}
          </EntriesField>
          <OtpFields user={name} isSet={!!user?.hasOtpKey} values={values} update={update} submitted={submitted} hasField={hasField} />
          <OptionalFieldset legend="Operator" empty={values.operatorGroups.length === 0}>
            <Stack gap="xs">
              <ListField
                label="Operator groups"
                placeholder="none"
                suggestions={groups}
                value={values.operatorGroups}
                onChange={(value) => update('operatorGroups', value)}
                hidden={!hasField(values, 'operatorGroups')}
                check={(group) => missingError(group, groups, 'operator group')}
                hint="The user can then only run the commands of these groups. You add groups at System > Login Options."
              />
              {values.operatorGroups.length > 0 && (
                <Alert color="yellow" py="xs">
                  Operators can't sign in to this app.
                  {user &&
                    user.queued !== 'new' &&
                    user.operatorGroups.length === 0 &&
                    ' And VyOS leaves this user its administrator rights on the router. To take them away, delete the user, commit, and add it again as an operator.'}
                </Alert>
              )}
            </Stack>
          </OptionalFieldset>
          <OptionalFieldset
            legend="Other options"
            empty={values.homeDirectory === '' && values.principals.length === 0}
          >
            <Stack gap="xs">
              <TextField
                label="Home directory"
                placeholder={`/home/${name || 'alice'}`}
                value={values.homeDirectory}
                onChange={(value) => update('homeDirectory', value)}
                error={homeDirectoryError(values.homeDirectory)}
                hint="Files are not moved to a new directory. VyOS can't change it while the user is signed in."
              />
              <ListField
                label="Names in SSH certificates"
                placeholder="none"
                value={values.principals}
                onChange={(value) => update('principals', value)}
                check={loginNameError}
                hint="Who has a certificate with one of these names can sign in as this user. You choose the CA at Service > SSH."
              />
            </Stack>
          </OptionalFieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

interface PublicKeyFieldsProps {
  value: PublicKeyFormValues
  onChange: (values: Partial<PublicKeyFormValues>) => void
  isNew: boolean
  submitted: boolean
  isTwice: boolean
}

function PublicKeyFields({ value, onChange, isNew, submitted, isTwice }: PublicKeyFieldsProps) {
  const { identifier, type, key, options } = value

  function keyError() {
    // VyOS would accept the whole line, but SSH could not read the result.
    if (/\s/.test(key.trim())) return 'Enter only the long middle part, without the type and the name.'
    if (submitted && isNew && !key.trim()) return 'Enter the key.'
  }

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Key name"
          required={isNew}
          locked={!isNew}
          placeholder="alice@laptop"
          value={identifier}
          onChange={(identifier) => onChange({ identifier })}
          error={identifier.trim() ? isTwice && 'Already in the list. Enter another one.' : submitted && 'Enter a name.'}
        />
        <SelectField
          label="Type"
          required
          options={SSH_KEY_TYPES}
          empty="Choose a type"
          value={type}
          onChange={(type) => onChange({ type })}
          error={submitted && !type && 'Choose a type.'}
        />
      </SimpleGrid>
      <TextField
        label="Public key"
        required={isNew}
        placeholder={isNew ? 'AAAAC3NzaC1lZDI1NTE5…' : 'Set, leave blank to keep'}
        value={key}
        onChange={(key) => onChange({ key })}
        error={keyError()}
        hint="The long middle part of the line in the .pub file, between the type and the name."
      />
      <TextField
        label="Options"
        placeholder='from="192.0.2.0/24"'
        value={options}
        onChange={(options) => onChange({ options })}
        hint="Restrictions for this key, as in an authorized_keys file."
      />
    </Stack>
  )
}
