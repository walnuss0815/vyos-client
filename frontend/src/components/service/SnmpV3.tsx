import { Alert, Button, Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import { ipAddressError, newNameError, numberError } from '../../lib/fieldChecks'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import {
  BLANK_SNMP_GROUP,
  BLANK_SNMP_USER,
  BLANK_SNMP_V3_TRAP_TARGET,
  blankSnmpViewOid,
  parseSnmpGroups,
  parseSnmpUsers,
  parseSnmpV3TrapTargets,
  parseSnmpViews,
  randomEngineId,
  SNMP_ACCESS_MODES,
  SNMP_AUTH_TYPES,
  SNMP_PRIVACY_TYPES,
  SNMP_PROTOCOLS,
  SNMP_SECURITY_LEVELS,
  SNMP_TRAP_TYPES,
  snmpEngineIdToOps,
  snmpGroupPath,
  snmpGroupToOps,
  snmpUserPath,
  snmpUserToOps,
  snmpV3TrapTargetPath,
  snmpV3TrapTargetToOps,
  snmpViewPath,
  snmpViewToOps,
  type SnmpEngineId,
  type SnmpGroup,
  type SnmpGroupValues,
  type SnmpKeyState,
  type SnmpKeyValues,
  type SnmpUser,
  type SnmpUserValues,
  type SnmpV3TrapTarget,
  type SnmpV3TrapTargetValues,
  type SnmpView,
} from '../../lib/serviceSnmpForm'
import { compareStrings } from '../../lib/sortable'
import type { ConfigOp } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'
import DataTable, { type Column } from '../DataTable'
import DeleteAction from '../DeleteAction'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import RowAction from '../RowAction'
import SecretField from '../SecretField'
import Section from '../Section'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const accessName = (mode: string) => (mode === 'rw' ? 'read and write' : 'read')
const byName = (a: { name: string }, b: { name: string }) => compareStrings(a.name, b.name)
const namesOf = (rows: Queued<{ name: string }>[]) =>
  rows.filter((row) => row.queued !== 'deleted').map((row) => row.name)

const viewColumns: Column<SnmpView>[] = [
  { label: 'Name', render: (view) => view.name, compare: byName, mono: true },
  { label: 'Contains', render: (view) => view.oids.map(({ oid }) => oid).join(', '), mono: true },
  { label: 'Without', render: (view) => view.oids.flatMap(({ exclude }) => exclude).join(', '), mono: true },
]

const groupColumns: Column<SnmpGroup>[] = [
  { label: 'Name', render: (group) => group.name, compare: byName, mono: true },
  { label: 'View', render: (group) => group.view, mono: true },
  { label: 'Access', render: (group) => accessName(group.mode) },
  { label: 'Security level', render: (group) => group.securityLevel || 'auth', mono: true },
]

const userColumns: Column<SnmpUser>[] = [
  { label: 'Name', render: (user) => user.name, compare: byName, mono: true },
  { label: 'Group', render: (user) => user.group, mono: true },
  { label: 'Access', render: (user) => accessName(user.mode) },
  { label: 'Protected with', render: (user) => `${user.authType || 'md5'}, ${user.privacyType || 'des'}`, mono: true },
]

const trapTargetColumns: Column<SnmpV3TrapTarget>[] = [
  { label: 'Address', render: (target) => target.name, compare: byName, mono: true },
  { label: 'Port', render: (target) => target.port || '162', mono: true },
  { label: 'User', render: (target) => target.user, mono: true },
  { label: 'Type', render: (target) => target.type || 'inform', mono: true },
]

/** Everything of version 3, in the order in which the parts need each other. */
export default function SnmpV3() {
  const { snmpEngineId, rows } = useServiceConfig()
  const snmp = (service: unknown) => child(service, 'snmp')
  const views = rows(
    (service) => parseSnmpViews(snmp(service)),
    (row) => snmpViewPath(row.name),
  )
  const groups = rows(
    (service) => parseSnmpGroups(snmp(service)),
    (row) => snmpGroupPath(row.name),
  )
  const users = rows(
    (service) => parseSnmpUsers(snmp(service)),
    (row) => snmpUserPath(row.name),
  )
  const targets = rows(
    (service) => parseSnmpV3TrapTargets(snmp(service)),
    (row) => snmpV3TrapTargetPath(row.name),
  )

  return (
    <>
      <Section
        title="Version 3"
        help="Users log in with two passwords, and everything is encrypted. A user belongs to a group, and the group's view says which values it can see."
      >
        <EngineIdForm config={snmpEngineId} users={users} />
      </Section>
      <RowSection
        title="Views"
        rowName="view"
        kind="SNMP view"
        rows={views}
        columns={viewColumns}
        path={snmpViewPath}
        form={(row, onClose) => <ViewForm row={row} rows={views} onClose={onClose} />}
      />
      <RowSection
        title="Groups"
        rowName="group"
        kind="SNMP group"
        rows={groups}
        columns={groupColumns}
        path={snmpGroupPath}
        form={(row, onClose) => <GroupForm row={row} rows={groups} views={namesOf(views)} onClose={onClose} />}
      />
      <RowSection
        title="Users"
        rowName="user"
        kind="SNMP user"
        rows={users}
        columns={userColumns}
        path={snmpUserPath}
        form={(row, onClose) => (
          <UserForm
            row={row}
            rows={users}
            groups={namesOf(groups)}
            hasEngineId={snmpEngineId.engineId !== ''}
            onClose={onClose}
          />
        )}
      />
      <RowSection
        title="Trap targets (v3)"
        rowName="v3 target"
        kind="SNMPv3 trap target"
        rows={targets}
        columns={trapTargetColumns}
        path={snmpV3TrapTargetPath}
        form={(row, onClose) => <TrapTargetForm row={row} rows={targets} users={namesOf(users)} onClose={onClose} />}
      />
    </>
  )
}

interface RowSectionProps<T> {
  title: string
  /** What a row is, such as "group". */
  rowName: string
  /** What a row is called elsewhere, such as "SNMP group". */
  kind: string
  rows: Queued<T>[]
  columns: Column<T>[]
  path: (name: string) => string[]
  /** `row` is undefined for a new one. */
  form: (row: T | undefined, onClose: () => void) => ReactNode
}

function RowSection<T extends { name: string }>({
  title,
  rowName,
  kind,
  rows,
  columns,
  path,
  form,
}: RowSectionProps<T>) {
  const [open, setOpen] = useState<{ row?: T }>()

  return (
    <Section title={title} action={<Button onClick={() => setOpen({})}>Add {rowName}</Button>}>
      <DataTable
        rows={rows}
        rowKey={(row) => row.name}
        columns={columns}
        actions={(row) => {
          const target = `${kind} ${row.name}`
          return (
            <>
              {row.queued !== 'deleted' && <RowAction kind="edit" target={target} onClick={() => setOpen({ row })} />}
              <DeleteAction row={row} path={path(row.name)} target={target} />
            </>
          )
        }}
        empty={`No ${rowName}s yet.`}
      />
      {open && form(open.row, () => setOpen(undefined))}
    </Section>
  )
}

function engineIdError(input: string) {
  const value = input.trim()
  if (value && !/^([0-9a-f]{2}){1,18}$/.test(value))
    return 'Enter an even number of digits from 0 to 9 and a to f, at most 36.'
}

function EngineIdForm({ config, users }: { config: QueuedNode<SnmpEngineId>; users: SnmpUser[] }) {
  const hasHashes = users.some((user) => user.isAuthHashed || user.isPrivacyHashed)

  return (
    <SettingsForm<SnmpEngineId> target="SNMPv3" saved={config} committed={config.committed} toOps={snmpEngineIdToOps}>
      {({ values, update, submitted }) => (
        <Stack gap="xs">
          <TextField
            label="Engine ID"
            placeholder="none"
            value={values.engineId}
            onChange={(value) => update('engineId', value)}
            error={
              engineIdError(values.engineId) ??
              (submitted && !values.engineId.trim() && users.length > 0 && 'Users need an engine ID.')
            }
            hint="Identifies this router. It has to be different on every device."
          />
          {hasHashes && values.engineId.trim() !== config.engineId && (
            <Alert color="yellow" py="xs">
              The passwords of all users stop working with another engine ID. Enter them again for each user, in the
              same commit.
            </Alert>
          )}
        </Stack>
      )}
    </SettingsForm>
  )
}

interface FormProps<T> {
  /** undefined = adding a new one. */
  row?: T
  rows: Queued<T>[]
  onClose: () => void
}

interface NameFieldProps {
  row?: { name: string }
  rows: Queued<{ name: string }>[]
  value: string
  onChange: (value: string) => void
  submitted: boolean
  placeholder: string
}

function NameField({ row, rows, value, onChange, submitted, placeholder }: NameFieldProps) {
  const name = value.trim()
  return (
    <TextField
      label="Name"
      required={!row}
      locked={!!row}
      data-autofocus={row ? undefined : true}
      placeholder={placeholder}
      value={value}
      onChange={onChange}
      error={
        !row &&
        (submitted || name) &&
        (newNameError(name, rows) ?? (/[\s()|-]/.test(name) && 'Leave out spaces, brackets, | and -.'))
      }
    />
  )
}

function queueRow(ops: ConfigOp[], row: object | undefined, text: string) {
  queueChanges(ops, { kind: row ? 'changed' : 'new', text })
}

const oidError = (value: string) => (/^\d+(\.\d+)*$/.test(value) ? undefined : 'Enter numbers with dots, like 1.3.6.1.')

function ViewForm({ row, rows, onClose }: FormProps<SnmpView>) {
  const [nameInput, setNameInput] = useState(row?.name ?? '')
  // 1 is everything.
  const [oids, setOids] = useState(row?.oids ?? [{ ...blankSnmpViewOid(), oid: '1' }])

  const name = nameInput.trim()
  const ops = snmpViewToOps(name, row?.oids ?? [], oids)

  return (
    <FormDrawer
      title={row ? `Edit SNMP view ${name}` : 'Add SNMP view'}
      dirty={row ? ops.length > 0 : name !== '' || ops.length > 1}
      onSubmit={() => queueRow(ops, row, `SNMP view ${name}`)}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <NameField
            row={row}
            rows={rows}
            value={nameInput}
            onChange={setNameInput}
            submitted={submitted}
            placeholder="everything"
          />
          <EntriesField
            legend="Values"
            entryName="OID"
            entries={oids}
            onChange={setOids}
            blank={blankSnmpViewOid}
            error={submitted && oids.length === 0 && 'Add at least one OID.'}
          >
            {(entry, change, isNew) => (
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <EntryNameField
                  label="OID"
                  names={oids.map(({ oid }) => oid)}
                  value={entry.oid}
                  onChange={(oid) => change({ oid })}
                  isNew={isNew || !row}
                  submitted={submitted}
                  placeholder="1.3.6.1"
                  check={oidError}
                  hint="A branch of the tree of values, with everything below it. 1 is the whole tree."
                />
                <TextField
                  label="Mask"
                  placeholder="none"
                  value={entry.mask}
                  onChange={(mask) => change({ mask })}
                  error={
                    entry.mask.trim() &&
                    !/^[0-9a-f]{2}([.:][0-9a-f]{2})*$/.test(entry.mask.trim()) &&
                    'Enter pairs of digits like ff.a0.'
                  }
                  hint="Which numbers of the OID have to match. Rarely needed."
                />
                <ListField
                  label="Without"
                  placeholder="none"
                  value={entry.exclude}
                  onChange={(exclude) => change({ exclude })}
                  check={oidError}
                  hint="Branches below it that are left out."
                />
              </SimpleGrid>
            )}
          </EntriesField>
        </Stack>
      )}
    </FormDrawer>
  )
}

function GroupForm({ row, rows, views, onClose }: FormProps<SnmpGroup> & { views: string[] }) {
  const [nameInput, setNameInput] = useState(row?.name ?? '')
  const [values, setValues] = useState<SnmpGroupValues>(row ?? BLANK_SNMP_GROUP)

  const name = nameInput.trim()
  const ops = snmpGroupToOps(name, row, values)

  function field(key: keyof SnmpGroupValues) {
    return { value: values[key], onChange: (value: string) => setValues((v) => ({ ...v, [key]: value })) }
  }

  function viewError(submitted: boolean) {
    if (values.view && !views.includes(values.view)) return 'This view does not exist. Choose another one.'
    if (!submitted || values.view) return
    return views.length > 0 ? 'Choose a view.' : 'Add a view first.'
  }

  return (
    <FormDrawer
      title={row ? `Edit SNMP group ${name}` : 'Add SNMP group'}
      dirty={ops.length > 0 || (!row && name !== '')}
      onSubmit={() => queueRow(ops, row, `SNMP group ${name}`)}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <NameField
            row={row}
            rows={rows}
            value={nameInput}
            onChange={setNameInput}
            submitted={submitted}
            placeholder="monitoring"
          />
          <SelectField
            label="View"
            required
            data-autofocus={row ? true : undefined}
            options={views}
            empty="Choose a view"
            {...field('view')}
            error={viewError(submitted)}
            hint="Which values the users of the group can see."
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Access"
              options={SNMP_ACCESS_MODES}
              empty="Default (ro)"
              {...field('mode')}
              hint="ro can only read values, rw can also change some."
            />
            <SelectField
              label="Security level"
              options={SNMP_SECURITY_LEVELS}
              empty="Default (auth)"
              {...field('securityLevel')}
              hint="What a request needs at least: priv is encrypted, auth only proves who sent it, and noauth neither."
            />
          </SimpleGrid>
        </Stack>
      )}
    </FormDrawer>
  )
}

interface UserFormProps extends FormProps<SnmpUser> {
  groups: string[]
  /** Whether SNMPv3 has an engine ID, without which VyOS accepts no users. */
  hasEngineId: boolean
}

function UserForm({ row, rows, groups, hasEngineId, onClose }: UserFormProps) {
  const [nameInput, setNameInput] = useState(row?.name ?? '')
  const [values, setValues] = useState<SnmpUserValues>(row ?? BLANK_SNMP_USER)
  const [engineId, setEngineId] = useState(() => (hasEngineId ? '' : randomEngineId()))

  const name = nameInput.trim()
  const ops = snmpUserToOps(name, row, values)
  const engineOps = hasEngineId ? [] : snmpEngineIdToOps({ engineId: '' }, { engineId })

  function field(key: 'group' | 'mode') {
    return { value: values[key], onChange: (value: string) => setValues((v) => ({ ...v, [key]: value })) }
  }

  function groupError(submitted: boolean) {
    if (values.group && !groups.includes(values.group)) return 'This group does not exist. Choose another one.'
    if (!submitted || values.group) return
    return groups.length > 0 ? 'Choose a group.' : 'Add a group first.'
  }

  return (
    <FormDrawer
      title={row ? `Edit SNMP user ${name}` : 'Add SNMP user'}
      dirty={ops.length > 0 || (!row && name !== '')}
      onSubmit={() => queueRow([...engineOps, ...ops], row, `SNMP user ${name}`)}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <NameField
            row={row}
            rows={rows}
            value={nameInput}
            onChange={setNameInput}
            submitted={submitted}
            placeholder="monitoring"
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Group"
              required
              data-autofocus={row ? true : undefined}
              options={groups}
              empty="Choose a group"
              {...field('group')}
              error={groupError(submitted)}
            />
            <SelectField
              label="Access"
              options={SNMP_ACCESS_MODES}
              empty="Default (ro)"
              {...field('mode')}
              hint="Can't be more than the group allows."
            />
          </SimpleGrid>
          <KeyFields
            row={row}
            values={values}
            onChange={(keys) => setValues((v) => ({ ...v, ...keys }))}
            submitted={submitted}
            path={snmpUserPath(name)}
          />
          {!hasEngineId && (
            <TextField
              label="Engine ID"
              required
              value={engineId}
              onChange={setEngineId}
              error={engineIdError(engineId) ?? (submitted && !engineId.trim() && 'Enter an engine ID.')}
              hint="Identifies this router, and the first user needs it. This one is random. It has to be different on every device."
            />
          )}
        </Stack>
      )}
    </FormDrawer>
  )
}

interface KeyFieldsProps {
  row?: SnmpKeyState & SnmpKeyValues
  values: SnmpKeyValues
  onChange: (values: Partial<SnmpKeyValues>) => void
  submitted: boolean
  path: string[]
}

/** Both passwords, which VyOS always needs. */
function KeyFields({ row, values, onChange, submitted, path }: KeyFieldsProps) {
  const typeChanged = (values.authType || 'md5') !== (row?.authType || 'md5')

  function passwordError(password: SnmpKeyValues['authPassword'], isSet = false, isHashed = false) {
    if (password) {
      if (password.includes("'")) return "Leave out the single quote (')."
      return password.trim().length < 8 && 'Enter at least 8 characters.'
    }
    if (isHashed && typeChanged) return 'Enter it again: what is stored only fits the old type of login.'
    return submitted && !isSet && 'Enter at least 8 characters.'
  }

  return (
    <>
      <Fieldset legend="Login">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SecretField
            label="Login password"
            required
            value={values.authPassword}
            onChange={(authPassword) => onChange({ authPassword })}
            isSet={row?.hasAuthPassword ?? false}
            path={[...path, 'auth', 'plaintext-password']}
            error={passwordError(values.authPassword, row?.hasAuthPassword, row?.isAuthHashed)}
          />
          <SelectField
            label="Login type"
            options={SNMP_AUTH_TYPES}
            empty="Default (md5)"
            value={values.authType}
            onChange={(authType) => onChange({ authType })}
            hint="sha is safer, if the other side supports it."
          />
        </SimpleGrid>
      </Fieldset>
      <Fieldset legend="Encryption">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SecretField
            label="Encryption password"
            required
            value={values.privacyPassword}
            onChange={(privacyPassword) => onChange({ privacyPassword })}
            isSet={row?.hasPrivacyPassword ?? false}
            path={[...path, 'privacy', 'plaintext-password']}
            error={passwordError(values.privacyPassword, row?.hasPrivacyPassword, row?.isPrivacyHashed)}
          />
          <SelectField
            label="Encryption type"
            options={SNMP_PRIVACY_TYPES}
            empty="Default (des)"
            value={values.privacyType}
            onChange={(privacyType) => onChange({ privacyType })}
            hint="aes is safer, if the other side supports it."
          />
        </SimpleGrid>
      </Fieldset>
    </>
  )
}

function TrapTargetForm({ row, rows, users, onClose }: FormProps<SnmpV3TrapTarget> & { users: string[] }) {
  const [nameInput, setNameInput] = useState(row?.name ?? '')
  const [values, setValues] = useState<SnmpV3TrapTargetValues>(row ?? BLANK_SNMP_V3_TRAP_TARGET)

  const name = nameInput.trim()
  const ops = snmpV3TrapTargetToOps(name, row, values)

  function field(key: 'user' | 'type' | 'protocol' | 'port') {
    return { value: values[key], onChange: (value: string) => setValues((v) => ({ ...v, [key]: value })) }
  }

  return (
    <FormDrawer
      title={row ? `Edit SNMPv3 trap target ${name}` : 'Add SNMPv3 trap target'}
      dirty={ops.length > 0 || (!row && name !== '')}
      onSubmit={() => queueRow(ops, row, `SNMPv3 trap target ${name}`)}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Address"
              required={!row}
              locked={!!row}
              data-autofocus={row ? undefined : true}
              placeholder="192.0.2.10"
              value={nameInput}
              onChange={setNameInput}
              error={
                !row && (name ? (newNameError(name, rows) ?? ipAddressError(name)) : submitted && 'Enter an address.')
              }
            />
            <TextField
              label="Port"
              data-autofocus={row ? true : undefined}
              inputMode="numeric"
              placeholder="162"
              {...field('port')}
              error={numberError(values.port, 1, 65535)}
            />
            <SelectField
              label="Type"
              options={SNMP_TRAP_TYPES}
              empty="Default (inform)"
              {...field('type')}
              hint="inform is repeated until the target confirms it, trap is sent only once."
            />
            <SelectField label="Protocol" options={SNMP_PROTOCOLS} empty="Default (udp)" {...field('protocol')} />
          </SimpleGrid>
          <SuggestField
            label="User"
            suggestions={users}
            {...field('user')}
            hint="The name and the passwords have to be the same as at the target."
          />
          <KeyFields
            row={row}
            values={values}
            onChange={(keys) => setValues((v) => ({ ...v, ...keys }))}
            submitted={submitted}
            path={snmpV3TrapTargetPath(name)}
          />
        </Stack>
      )}
    </FormDrawer>
  )
}
