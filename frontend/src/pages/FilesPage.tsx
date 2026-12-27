import { Alert, Anchor, Badge, Breadcrumbs, Button, Code, Paper, Stack, Text, Title } from '@mantine/core'
import IconFile from '@tabler/icons-react/icons/IconFile'
import IconFolder from '@tabler/icons-react/icons/IconFolder'
import { Link, Navigate, useParams } from 'react-router-dom'
import { AreaAction } from '../components/AreaLayout'
import DataTable, { type Column } from '../components/DataTable'
import LoadState from '../components/LoadState'
import TextView from '../components/TextView'
import { useFileBrowserEntry, useFileBrowserRoots } from '../hooks/useFileBrowser'
import { ApiError } from '../lib/api'
import { downloadTextFile } from '../lib/downloadFile'
import { breadcrumbs, fileAddress, filePath } from '../lib/filePaths'
import type { FileBrowserEntry, FileBrowserResult } from '../lib/vyosApi'

/** Shows directories and files of the router. The backend decides which of
 * them can be opened. */
export default function FilesPage() {
  const { data, isError } = useFileBrowserRoots()
  // Without `top`, `*` is that of the route around App.
  const { top, '*': rest } = useParams()
  const address = top && `${top}/${rest}`

  function content() {
    if (!data?.enabled) return <Disabled />
    if (!address) return <Navigate to={fileAddress(data.roots[0])} replace />
    return <PathView path={filePath(address)} roots={data.roots} />
  }

  return (
    <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the list of browsable directories.">
      {data && content()}
    </LoadState>
  )
}

function Disabled() {
  return (
    <Paper withBorder p="md">
      <Title order={2} size="h5" mb={6}>
        The file browser is disabled
      </Title>
      <Text size="sm" c="dimmed">
        To use it, start this app with <Code>FILE_BROWSER_ENABLED=true</Code>. Everyone who can sign in here can then
        read files below /config and /var/log on the router.
      </Text>
    </Paper>
  )
}

function PathView({ path, roots }: { path: string; roots: string[] }) {
  const { data: entry, isError, error } = useFileBrowserEntry(path)
  const refused = error instanceof ApiError && error.status === 400

  const columns: Column<FileBrowserEntry>[] = [
    {
      label: 'Name',
      mono: true,
      render: ({ name, isDir, linkTarget, blocked }) => {
        const Icon = isDir ? IconFolder : IconFile
        const label = (
          <>
            <Icon aria-hidden size={16} stroke={1.75} className="shrink-0" />
            {isDir ? `${name}/` : name}
          </>
        )
        return (
          <>
            {blocked ? (
              <Text span size="xs" ff="monospace" c="dimmed" className="inline-flex items-center gap-1.5">
                {label} <Badge color="gray">Not shown</Badge>
              </Text>
            ) : (
              <Anchor
                component={Link}
                to={fileAddress(`${path}/${name}`)}
                inherit
                fz="xs"
                className="inline-flex items-center gap-1.5"
              >
                {label}
              </Anchor>
            )}
            {linkTarget && (
              <Text span size="xs" ff="monospace" c="dimmed">
                → {linkTarget}
              </Text>
            )}
          </>
        )
      },
    },
    { label: 'Permissions', render: (file) => file.permissions, mono: true },
    { label: 'Size', render: (file) => file.size },
    { label: 'Modified', render: (file) => file.modified },
  ]

  return (
    <Stack gap="md">
      <nav aria-label="Path">
        <Breadcrumbs separatorMargin={4} ff="monospace" fz="xs" className="flex-wrap">
          {breadcrumbs(path, roots).map((crumb) =>
            crumb.path === path ? (
              <Text key={crumb.path} span inherit aria-current="page" style={{ overflowWrap: 'anywhere' }}>
                {crumb.label}
              </Text>
            ) : (
              <Anchor key={crumb.path} component={Link} to={fileAddress(crumb.path)} inherit>
                {crumb.label}
              </Anchor>
            ),
          )}
        </Breadcrumbs>
      </nav>

      {refused ? (
        <Alert color="yellow">
          {path.endsWith('.boot') ? (
            <>
              This app doesn't show {path}, because it contains passwords and keys in plain text. See{' '}
              <Anchor component={Link} to="/config-tree/set-commands" inherit>
                Set Commands
              </Anchor>{' '}
              for the running configuration, with these values hidden.
            </>
          ) : (
            <>
              This app doesn't show {path}. It only opens files below {roots.join(' and ')}, but none that can contain
              unmasked passwords or keys, and none with unusual characters in the name.
            </>
          )}
        </Alert>
      ) : (
        <LoadState loaded={entry !== undefined} isError={isError} error={`Failed to load ${path}.`}>
          {entry?.isDirectory && (
            <DataTable
              rows={entry.entries ?? []}
              rowKey={(file) => file.name}
              columns={columns}
              empty="This directory is empty."
            />
          )}
          {entry && !entry.isDirectory && <FileView path={path} file={entry} />}
        </LoadState>
      )}
    </Stack>
  )
}

function FileView({ path, file }: { path: string; file: FileBrowserResult }) {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const details = [
    file.type,
    file.owner && `owner ${file.owner}`,
    file.permissions,
    file.modified && `modified ${file.modified}`,
  ]

  return (
    <Stack gap="xs">
      <AreaAction>
        <Button
          variant="default"
          onClick={() => downloadTextFile(file.isBinary ? `${name}.hexdump.txt` : name, file.content ?? '')}
        >
          {file.isBinary ? 'Download hex dump' : 'Download'}
        </Button>
      </AreaAction>
      <Text size="xs" c="dimmed">
        {details.filter(Boolean).join(' · ')}
      </Text>
      {file.isBinary && (
        <Text size="sm">Binary file, shown as a hex dump.</Text>
      )}
      {file.truncated && (
        <Alert color="yellow" py="xs">
          Content truncated: the file is too large. The download is incomplete too.
        </Alert>
      )}
      <TextView
        label={`Content of ${name}`}
        mah="70vh"
        // A hex dump needs its columns.
        style={file.isBinary ? undefined : { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
      >
        {file.content}
      </TextView>
    </Stack>
  )
}
