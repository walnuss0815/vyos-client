import { Alert, Badge, Button, Group, List, Stack, Text } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import InstantAction from '../../components/InstantAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import TextField from '../../components/TextField'
import { useContainerImages, usePullContainerImage } from '../../hooks/useContainerImages'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { containersWithImage, unusedImages } from '../../lib/containerImageMatch'
import { parseContainers } from '../../lib/containerParse'
import { formatBytes } from '../../lib/formatBytes'
import { compareNumbers, compareStrings } from '../../lib/sortable'
import { deleteContainerImage, type ContainerImage } from '../../lib/vyosApi'

const shortId = (image: ContainerImage) => image.id.replace(/^sha256:/, '').slice(0, 12)
const nameOf = (image: ContainerImage) => image.tags.filter((tag) => tag !== '<none>').join(', ') || shortId(image)

/** The images of containers. Everything here happens at once, without a
 * commit. */
export default function ImagesPage() {
  const { data, isError } = useContainerImages()
  const images = data ?? []
  const queryClient = useQueryClient()
  const config = useQueuedConfig('container')
  const [pulled, setPulled] = useState<string>()

  // An image counts as used if a container needs it now or after the commit.
  const { committed, ...queued } = config.node((tree) => ({ containers: parseContainers(tree) }), ['container'])
  const containers = [...committed.containers, ...queued.containers]
  const isConfigKnown = config.loaded && !config.isError
  const unused = isConfigKnown && !isError ? unusedImages(images, containers) : []

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['container-images'] })

  function describeUse(image: ContainerImage) {
    const names = containersWithImage(image, containers)
    if (names.length > 0) {
      return (
        <span className="inline-flex flex-wrap gap-1.5 align-middle">
          {names.map((name) => (
            <Badge
              key={name}
              component={Link}
              to={`/container/containers/${encodeURIComponent(name)}`}
              className="cursor-pointer hover:underline"
            >
              {name}
            </Badge>
          ))}
        </span>
      )
    }
    if (image.containers > 0) return `${image.containers} ${image.containers === 1 ? 'container' : 'containers'}`
    // Empty only if it is certain that nothing uses the image.
    return unused.includes(image) ? null : 'unknown'
  }

  const columns: Column<ContainerImage>[] = [
    { label: 'Name', render: nameOf, compare: (a, b) => compareStrings(nameOf(a), nameOf(b)), mono: true },
    { label: 'ID', render: shortId, mono: true },
    {
      label: 'Size',
      render: (image) => formatBytes(image.sizeBytes),
      compare: (a, b) => compareNumbers(a.sizeBytes, b.sizeBytes),
    },
    {
      label: 'Created',
      render: (image) => new Date(image.createdAt * 1000).toLocaleString(),
      compare: (a, b) => compareNumbers(a.createdAt, b.createdAt),
    },
    { label: 'Used by', render: describeUse },
  ]

  async function deleteAll() {
    const failures: string[] = []
    for (const image of unused) {
      try {
        await deleteContainerImage(image.id)
      } catch (err) {
        failures.push(`${nameOf(image)}: ${err instanceof Error ? err.message : 'failed'}`)
      }
    }
    await refresh()
    if (failures.length > 0) throw new Error(`Not deleted: ${failures.join('; ')}`)
  }

  return (
    <>
      <AreaAction>
        <PullAction onPulled={setPulled} />
      </AreaAction>

      <LoadState loaded={data !== undefined} isError={isError} error="Failed to load container images.">
        <Stack gap="md">
          {pulled && (
            <Alert color="green" py="xs" withCloseButton closeButtonLabel="Dismiss" onClose={() => setPulled(undefined)}>
              Pulled {pulled}.
            </Alert>
          )}
          {config.isError && (
            <Alert color="yellow" py="xs">
              The configuration of the containers could not be loaded, so this page can't tell which images are unused.
            </Alert>
          )}
          {unused.length > 0 && (
            <Group justify="space-between">
              <Text size="sm" c="dimmed">
                {unused.length === 1 ? 'No container uses 1 of the images.' : `No container uses ${unused.length} of the images.`}
              </Text>
              <InstantAction
                title={unused.length === 1 ? 'Delete 1 unused image?' : `Delete ${unused.length} unused images?`}
                confirmLabel="Delete"
                danger
                run={deleteAll}
                trigger={(props) => (
                  <Button variant="default" {...props}>
                    Delete unused images
                  </Button>
                )}
              >
                These images are deleted at once:
                <List size="sm" mt="xs" ff="monospace" style={{ overflowWrap: 'anywhere' }}>
                  {unused.map((image) => (
                    <List.Item key={image.id}>
                      {nameOf(image)} ({formatBytes(image.sizeBytes)})
                    </List.Item>
                  ))}
                </List>
              </InstantAction>
            </Group>
          )}
          <DataTable
            rows={images}
            rowKey={(image) => image.id}
            columns={columns}
            actions={(image) => {
              const users = containersWithImage(image, containers)
              return (
                <InstantAction
                  title={`Delete image ${nameOf(image)}?`}
                  confirmLabel="Delete"
                  danger
                  run={async () => {
                    await deleteContainerImage(image.id)
                    await refresh()
                  }}
                  trigger={(props) => <RowAction kind="delete" target={`image ${nameOf(image)}`} {...props} />}
                >
                  The image {nameOf(image)} (ID {shortId(image)}) is deleted at once.{' '}
                  {users.length > 0 &&
                    `It belongs to ${users.join(', ')}. Without it, ${users.length === 1 ? 'this container' : 'these containers'} can't start again.`}
                  {!isConfigKnown && 'It is not known whether a container needs it.'}
                </InstantAction>
              )
            }}
            empty="No images yet."
            emptyAction={<PullAction onPulled={setPulled} />}
          />
        </Stack>
      </LoadState>
    </>
  )
}

function PullAction({ onPulled }: { onPulled: (name: string) => void }) {
  const [input, setInput] = useState('')
  const [pulling, setPulling] = useState(false)
  const pullImage = usePullContainerImage()

  async function pull() {
    const name = input.trim()
    setPulling(true)
    try {
      await pullImage(name)
      setInput('')
      onPulled(name)
    } finally {
      setPulling(false)
    }
  }

  return (
    <InstantAction
      title="Pull an image?"
      confirmLabel="Pull"
      hasField
      disabled={input.trim() === ''}
      run={pull}
      trigger={(props) => <Button {...props}>Pull image</Button>}
    >
      <Stack gap="sm">
        <TextField
          label="Image"
          required
          data-autofocus
          disabled={pulling}
          placeholder="docker.io/library/nginx:1.27"
          value={input}
          onChange={setInput}
        />
        <span>
          The image is downloaded at once. That can take several minutes, without showing any progress. You can close
          this window in the meantime.
        </span>
      </Stack>
    </InstantAction>
  )
}
