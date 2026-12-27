import { Badge } from '@mantine/core'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import { blankRadiusServer, radiusServersToOps, type RadiusServer } from '../../lib/vpnAuthForm'
import { fieldOf, type VpnFormProps } from '../../lib/vpnFields'
import CheckField from '../CheckField'
import SecretField from '../SecretField'
import TextField from '../TextField'
import VpnEntryDrawer from './VpnEntryDrawer'
import VpnList from './VpnList'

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
}: RadiusServerListProps) {
  const defaultPort = accounting ? '1813' : '1812'

  return (
    <VpnList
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
      badges={(server) => (
        <>
          {server.disabled && <Badge color="gray">Disabled</Badge>}
          {canSkipAccounting && server.noAccounting && <Badge color="gray">No accounting</Badge>}
        </>
      )}
      form={(server, onClose) => (
        <VpnEntryDrawer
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
              </>
            )
          }}
        </VpnEntryDrawer>
      )}
    />
  )
}

interface RadiusKeyFieldProps extends VpnFormProps<RadiusServer> {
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
