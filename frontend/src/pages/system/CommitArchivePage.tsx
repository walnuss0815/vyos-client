import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import type { Column } from '../../components/DataTable'
import EntriesField from '../../components/EntriesField'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import ArchiveLocationFields from '../../components/system/ArchiveLocationFields'
import TextField from '../../components/TextField'
import VrfField from '../../components/VrfField'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useHasOption } from '../../hooks/useHasOption'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import { maskValue } from '../../lib/masking'
import type { Queued, QueuedNode } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import {
  archivePath,
  archiveSettingsToOps,
  blankLocation,
  hasNamedLocations,
  locationAddress,
  locationToOps,
  locationUrlsToOps,
  parseArchiveSettings,
  parseLocations,
  parseLocationUrls,
  type ArchiveConfig,
  type ArchiveLocation,
  type ArchiveSettings,
} from '../../lib/systemArchiveForm'
import { usePendingChangesStore } from '../../store/pendingChanges'

const HELP = 'Servers that get a copy of the configuration after each commit.'

const columns: Column<ArchiveLocation>[] = [
  { label: 'Name', render: (location) => location.name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  { label: 'Address', render: locationAddress, mono: true },
  { label: 'User', render: (location) => location.username || 'none', mono: true },
]

export default function CommitArchivePage() {
  const { node, rows, loaded, isError } = useQueuedConfig('system')
  const info = useSystemInfo()
  // The list itself is there in all versions.
  const hasNames = useHasOption(archivePath('location', '', 'sftp'), 2026, 10)
  const settings = node(parseArchiveSettings, ['system', 'config-management'])
  const { system } = node((system) => ({ system }), ['system'])

  return (
    <LoadState
      loaded={loaded && (info.data !== undefined || info.isError)}
      isError={isError}
      error="Failed to load system configuration."
    >
      <Stack gap="xs" mb="md">
        <Alert color="yellow" py="xs">
          A copy contains the whole configuration, also all keys and passwords. Only send it to a server that you
          trust.
        </Alert>
        <Text size="sm" c="dimmed">
          Each commit waits for the upload, about 10 seconds for a server that doesn&apos;t answer. If the upload
          fails, the commit is still applied, and this app doesn&apos;t notice it: check on the server that a new file
          has arrived.
        </Text>
      </Stack>

      {hasNamedLocations(system, hasNames) ? (
        <Locations locations={rows(parseLocations, (location) => archivePath('location', location.name))} />
      ) : (
        <LocationUrls urls={node((system) => ({ urls: parseLocationUrls(system) }), archivePath('location'))} />
      )}

      <Section title="Settings">
        <Settings settings={settings} />
      </Section>
    </LoadState>
  )
}

function Locations({ locations }: { locations: Queued<ArchiveLocation>[] }) {
  return (
    <EntryList
      title="Destinations"
      main
      help={HELP}
      noun="destination"
      rows={locations}
      path={(name) => archivePath('location', name)}
      columns={columns}
      form={(location, onClose) => (
        <EntryDrawer
          noun="destination"
          namePlaceholder="nas"
          entry={location}
          blank={blankLocation()}
          rows={locations}
          toOps={locationToOps}
          onClose={onClose}
        >
          {(form) => <ArchiveLocationFields {...form} named />}
        </EntryDrawer>
      )}
    />
  )
}

interface UrlEntry extends ArchiveLocation {
  /** The address of one that exists, with a masked login. */
  url?: string
}

const toEntries = (urls: string[]): { entries: UrlEntry[] } => ({
  entries: urls.map((url) => ({ ...blankLocation(), url })),
})

/** For versions of VyOS where each destination is a single address. It can only
 * be removed and entered again, because its password is not known here. */
function LocationUrls({ urls }: { urls: QueuedNode<{ urls: string[] }> }) {
  const changes = usePendingChangesStore((s) => s.changes)
  const path = archivePath('location')
  const queued = new Map(
    changes.flatMap(({ op }) =>
      op.op === 'set' && op.value && op.path.join(' ') === path.join(' ')
        ? [[maskValue(path, op.value), op.value] as const]
        : [],
    ),
  )
  const urlsOf = (entries: UrlEntry[]) => entries.flatMap(({ url }) => url ?? [])

  return (
    <Section title="Destinations" help={HELP}>
      <SettingsForm
        target="Destinations"
        saved={toEntries(urls.urls)}
        committed={toEntries(urls.committed.urls)}
        toOps={(before, after) =>
          locationUrlsToOps(
            urlsOf(before.entries),
            { kept: urlsOf(after.entries), added: after.entries.filter(({ url }) => !url) },
            queued,
          )
        }
      >
        {({ values: { entries }, update, submitted, hasField }) => (
          <EntriesField
            legend="Servers"
            entryName="destination"
            entries={entries}
            onChange={(entries) => update('entries', entries)}
            blank={(): UrlEntry => blankLocation()}
          >
            {(entry, change) =>
              entry.url ? (
                <TextField
                  label="Address"
                  disabled
                  value={entry.url}
                  onChange={() => {}}
                  hint="To change it, remove it and add it again. User name and password are hidden."
                />
              ) : (
                <ArchiveLocationFields
                  values={entry}
                  update={(key, value) => change({ [key]: value })}
                  submitted={submitted}
                  hasField={hasField}
                  named={false}
                />
              )
            }
          </EntriesField>
        )}
      </SettingsForm>
    </Section>
  )
}

function Settings({ settings }: { settings: QueuedNode<ArchiveConfig> }) {
  return (
    <SettingsForm<ArchiveSettings>
      target="Commit archive"
      saved={settings}
      committed={settings.committed}
      toOps={archiveSettingsToOps}
    >
      {({ values, update, hasField }) => {
        const field = fieldOf({ values, update, hasField })
        const revisions = values.revisions.trim()
        const isLower = Number(revisions) < Number(settings.committed.revisions || 0)
        return (
          <Stack gap="sm">
            <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
              <TextField
                label="Versions kept on the router"
                inputMode="numeric"
                placeholder="none"
                {...field('revisions')}
                error={
                  numberError(revisions, 1, 65535) ??
                  (!revisions &&
                    settings.needsRevisions &&
                    'Needed, because System > General is set to reload if a change is not confirmed.')
                }
                hint="One for each commit, for System > History and for backups. Without a number, VyOS keeps none."
              />
              <TextField
                label="Source address"
                placeholder="automatic"
                {...field('sourceAddress')}
                error={ipAddressError(values.sourceAddress)}
                hint="The address of the router that copies are sent from. Not used for git."
              />
              <VrfField {...field('vrf')} />
            </SimpleGrid>
            {revisions !== '' && isLower && (
              <Alert color="yellow" py="xs">
                Older versions than these can't be restored any more. If you raise the number again later, the old
                entries in the history can show the changes of other commits.
              </Alert>
            )}
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
