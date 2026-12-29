import { Alert, Stack, Text } from '@mantine/core'
import type { Column } from '../../components/DataTable'
import EntryList from '../../components/EntryList'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import StunnelDrawer from '../../components/service/StunnelDrawer'
import SettingsForm from '../../components/SettingsForm'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { child } from '../../lib/configTree'
import {
  describeListen,
  describeTarget,
  needsKey,
  parseStunnelEntries,
  STUNNEL_LOG_LEVELS,
  stunnelPath,
  stunnelSettingsToOps,
  type StunnelEntry,
  type StunnelMode,
  type StunnelSettings,
} from '../../lib/serviceStunnelForm'
import { compareStrings } from '../../lib/sortable'

const NAME = 'Stunnel'

const columns: Column<StunnelEntry>[] = [
  { label: 'Name', render: (entry) => entry.name, compare: (a, b) => compareStrings(a.name, b.name), mono: true },
  { label: 'Listens on', render: describeListen, mono: true },
  { label: 'Connects to', render: describeTarget, mono: true },
  { label: 'Protocol', render: (entry) => entry.protocol, mono: true },
]

const serverColumns: Column<StunnelEntry>[] = [
  ...columns,
  { label: 'Lets in', render: (entry) => (needsKey(entry) ? 'only with a key' : 'everyone') },
]

export default function StunnelPage() {
  const { stunnel, rows, loaded, isError } = useServiceConfig()
  const entries = (mode: StunnelMode) =>
    rows(
      (service) => parseStunnelEntries(child(service, 'stunnel'), mode),
      ({ name }) => stunnelPath(mode, name),
    )
  const servers = entries('server')
  const clients = entries('client')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load service configuration.">
      <Stack gap="xs" mb="lg">
        <Text size="sm">
          Encrypts connections with TLS for programs that can&apos;t do it themselves. VyOS 2025.11 does not have it yet.
        </Text>
        <Alert color="yellow" py="xs" title="Certificates are never checked">
          VyOS doesn&apos;t have stunnel check the certificate of the other side, not even with a certificate authority.
          Nobody can just listen in, but someone on the way can pretend to be the server and then read everything. Only
          use it where you trust the network, or inside a VPN. A server can at least demand a key from its clients.
        </Alert>
      </Stack>
      <EntryList
        title="Servers"
        help="They accept encrypted connections and pass them on without TLS. Example: an old web interface at 192.168.1.20 port 80 gets a server that listens on port 8443 with a certificate."
        noun="server"
        area={NAME}
        rows={servers}
        path={(name) => stunnelPath('server', name)}
        columns={serverColumns}
        form={(entry, onClose) => (
          <StunnelDrawer mode="server" entry={entry} rows={servers} others={clients} onClose={onClose} />
        )}
      />
      <EntryList
        title="Clients"
        help="They accept connections without TLS and pass them on encrypted. Example: a scanner that can't encrypt sends its mail to port 2525 of the router, and the client passes it on to smtp.example.com port 465."
        noun="client"
        area={NAME}
        rows={clients}
        path={(name) => stunnelPath('client', name)}
        columns={columns}
        form={(entry, onClose) => (
          <StunnelDrawer mode="client" entry={entry} rows={clients} others={servers} onClose={onClose} />
        )}
      />
      {(stunnel.enabled || stunnel.logLevel || stunnel.committed.logLevel) && (
        <Section title="Settings">
          <SettingsForm<StunnelSettings>
            target={NAME}
            saved={stunnel}
            committed={stunnel.committed}
            toOps={stunnelSettingsToOps}
          >
            {({ values, update }) => (
              <SelectField
                label="Log level"
                options={STUNNEL_LOG_LEVELS}
                empty="Default (notice)"
                value={values.logLevel}
                onChange={(value) => update('logLevel', value)}
                hint="info also logs what was agreed on for each connection. The entries are on the Logs page."
              />
            )}
          </SettingsForm>
        </Section>
      )}
    </LoadState>
  )
}
