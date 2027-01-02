import { Badge, SimpleGrid, Stack } from '@mantine/core'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { blankRadiusServer, radiusServersToOps, type RadiusServer } from '../../lib/vpnAuthForm'
import { fieldOf, type FormState } from '../../lib/formFields'
import CheckField from '../CheckField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import TextField from '../TextField'
import EntryDrawer from '../EntryDrawer'
import EntryList from '../EntryList'

interface RadiusServerListProps {
  area: string
  /** The full config path of the list. */
  path: string[]
  servers: Queued<RadiusServer>[]
  title?: string
  noun?: string
  help?: string
  /** For servers that only count the sessions. */
  accounting?: boolean
  /** Whether servers have an option to not count the sessions. */
  canSkipAccounting?: boolean
  /** For L2TP, PPTP and SSTP, which have more options. */
  isPpp?: boolean
  /** What happens to those who are connected if the VPN server restarts for a change of a server. Asks before a
   * server is deleted, disabled or enabled. */
  restartWarning?: string
}

/** The RADIUS servers that a VPN server asks. */
export default function RadiusServerList({
  area,
  path,
  servers,
  title = 'RADIUS servers',
  noun = 'RADIUS server',
  help,
  accounting,
  canSkipAccounting,
  isPpp,
  restartWarning,
}: RadiusServerListProps) {
  const defaultPort = accounting ? '1813' : '1812'

  return (
    <EntryList
      title={title}
      help={help}
      noun={noun}
      area={area}
      rows={servers}
      path={(name) => [...path, name]}
      columns={[
        {
          label: 'Address',
          render: (server) => server.name,
          compare: (a, b) => compareNames(a.name, b.name),
          mono: true,
        },
        { label: 'Port', render: (server) => server.port || defaultPort },
        { label: 'Key', render: (server) => (server.isSet.key ? 'set' : 'none') },
      ]}
      isDisabled={(server) => server.disabled}
      warning={() => restartWarning}
      disableWarning={() => restartWarning}
      enableWarning={() => restartWarning}
      badges={(server) => (
        <>
          {canSkipAccounting && server.noAccounting && <Badge color="gray">No accounting</Badge>}
          {server.backup && <Badge color="gray">Backup</Badge>}
        </>
      )}
      form={(server, onClose) => (
        <EntryDrawer
          noun={noun}
          area={area}
          nameLabel="Address"
          namePlaceholder="192.0.2.9"
          checkName={(name) => ipAddressError(name, 'IPv4')}
          entry={server}
          blank={blankRadiusServer()}
          rows={servers}
          toOps={(before, after) => radiusServersToOps(path, before ? [before] : [], [after])}
          onClose={onClose}
        >
          {(form) => {
            const field = fieldOf(form)
            return (
              <>
                <RadiusKeyField {...form} path={[...path, form.values.name.trim()]} />
                <TextField
                  label="Port"
                  inputMode="numeric"
                  placeholder={defaultPort}
                  {...field('port')}
                  error={numberError(form.values.port, 1, 65535)}
                />
                <CheckField label="Disabled" {...field('disabled')} />
                {canSkipAccounting && <CheckField label="Don't send accounting data" {...field('noAccounting')} />}
                {isPpp && <PppRadiusFields {...form} />}
              </>
            )
          }}
        </EntryDrawer>
      )}
    />
  )
}

function PppRadiusFields(form: FormState<RadiusServer>) {
  const field = fieldOf(form)
  const { accountingPort, priority, failTime, backup } = form.values

  return (
    <OptionalFieldset legend="Several servers and accounting" empty={!accountingPort && !priority && !failTime && !backup}>
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Priority"
            inputMode="numeric"
            placeholder="none"
            {...field('priority')}
            error={numberError(priority, 1, 255)}
            hint="Servers with a higher number get more of the requests."
          />
          <TextField
            label="Pause after a failure (seconds)"
            inputMode="numeric"
            placeholder="0"
            {...field('failTime')}
            error={numberError(failTime, 0, 600)}
            hint="How long this server isn't asked after it didn't answer."
          />
          <TextField
            label="Accounting port"
            inputMode="numeric"
            placeholder="1813"
            {...field('accountingPort')}
            error={numberError(accountingPort, 1, 65535)}
          />
        </SimpleGrid>
        <CheckField label="Only if no other server answers" {...field('backup')} />
      </Stack>
    </OptionalFieldset>
  )
}

interface RadiusKeyFieldProps extends FormState<RadiusServer> {
  /** The full config path of the server. */
  path: string[]
}

export function RadiusKeyField({ values, update, submitted, path }: RadiusKeyFieldProps) {
  return (
    <SecretField
      label="Key"
      required
      value={values.key}
      onChange={(key) => update('key', key)}
      isSet={values.isSet.key}
      path={[...path, 'key']}
      error={submitted && !values.isSet.key && !values.key?.trim() && 'Enter the key.'}
      hint="The same as on the RADIUS server."
    />
  )
}
