import { Alert, Anchor, Badge, Button, Checkbox, Stack } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import DataTable, { type Column } from '../../components/DataTable'
import InstantAction from '../../components/InstantAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import SystemUpdates from '../../components/system/SystemUpdates'
import TextField from '../../components/TextField'
import { useSystemImages } from '../../hooks/useSystemImages'
import { addSystemImage, deleteSystemImage, setDefaultSystemImage, type SystemImage } from '../../lib/vyosApi'

const columns: Column<SystemImage>[] = [{ label: 'Name', render: (image) => image.name, mono: true }]

/** The VyOS releases installed on the router, not the images of containers.
 * Everything here happens at once, without a commit. */
export default function ImagesPage() {
  const { data, isError } = useSystemImages()
  const images = data ?? []
  const queryClient = useQueryClient()
  const [installed, setInstalled] = useState<string>()

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['system-images'] })

  const running = images.find((image) => image.isRunning)
  const next = images.find((image) => image.isDefaultBoot)

  function onInstalled(message: string) {
    setInstalled(message || 'The image is installed.')
    return refresh()
  }

  return (
    <>
      <AreaAction>
        <InstallAction onInstalled={onInstalled} />
      </AreaAction>

      <LoadState loaded={data !== undefined} isError={isError} error="Failed to load system images.">
        <Stack gap="md">
          {installed && (
            <Alert color="green" py="xs" withCloseButton closeButtonLabel="Dismiss" onClose={() => setInstalled(undefined)}>
              <span className="whitespace-pre-line">{installed}</span>
            </Alert>
          )}
          {running && next && running.name !== next.name && (
            <Alert color="yellow" py="xs">
              The router still runs {running.name}. It starts {next.name} with the next reboot.{' '}
              <Anchor component={Link} to="/system/power" inherit>
                Go to Power
              </Anchor>
            </Alert>
          )}
          <DataTable
            rows={images}
            rowKey={(image) => image.name}
            columns={columns}
            badges={(image) => (
              <>
                {image.isRunning && <Badge color="green">Running</Badge>}
                {image.isDefaultBoot && <Badge>Default boot</Badge>}
              </>
            )}
            actions={(image) =>
              !image.isDefaultBoot && (
                <>
                  <InstantAction
                    title={`Set image ${image.name} as default boot?`}
                    confirmLabel="Set as default boot"
                    run={async () => {
                      await setDefaultSystemImage(image.name)
                      await refresh()
                    }}
                    trigger={(props) => <RowAction kind="default" label="Set as default boot" target={`image ${image.name}`} {...props} />}
                  >
                    The router starts this image from the next reboot on. Each image has its own saved configuration,
                    so an older image can start with older settings and passwords.
                  </InstantAction>
                  {!image.isRunning && (
                    <InstantAction
                      title={`Delete image ${image.name}?`}
                      confirmLabel="Delete"
                      danger
                      run={async () => {
                        await deleteSystemImage(image.name)
                        await refresh()
                      }}
                      trigger={(props) => <RowAction kind="delete" target={`image ${image.name}`} {...props} />}
                    >
                      The image is deleted at once, together with the configuration that is saved in it. The router can't
                      go back to it.
                    </InstantAction>
                  )}
                </>
              )
            }
            empty="No system images found."
          />
        </Stack>
      </LoadState>
      <div className="mt-6">
        <SystemUpdates
          install={(url) => <InstallAction key={url} label="Install this version" address={url} onInstalled={onInstalled} />}
        />
      </div>
    </>
  )
}

interface InstallActionProps {
  label?: string
  /** What the field for the address starts with. */
  address?: string
  onInstalled: (message: string) => Promise<unknown>
}

function InstallAction({ label = 'Install image', address = '', onInstalled }: InstallActionProps) {
  const [url, setUrl] = useState(address)
  const [acknowledged, setAcknowledged] = useState(false)
  const [installing, setInstalling] = useState(false)

  async function install() {
    setInstalling(true)
    try {
      const { message } = await addSystemImage(url.trim())
      setUrl(address)
      setAcknowledged(false)
      await onInstalled(message)
    } finally {
      setInstalling(false)
    }
  }

  return (
    <InstantAction
      title="Install image"
      confirmLabel="Install"
      hasField
      disabled={url.trim() === '' || !acknowledged}
      run={install}
      trigger={(props) => <Button {...props}>{label}</Button>}
    >
      <Stack gap="sm">
        <TextField
          label="Address of the ISO file"
          required
          data-autofocus
          disabled={installing}
          placeholder="https://example.com/vyos-rolling-latest.iso"
          value={url}
          onChange={setUrl}
        />
        <Alert color="yellow" py="xs">
          A reboot still starts the version that runs now. To change to the new one, set it as default boot afterwards and
          reboot. Changes you save after the install are missing in the new version.
        </Alert>
        <Alert color="red" py="xs">
          Downloading and installing a VyOS release can take many minutes, without showing any progress. If it fails
          halfway, you may need the router's console to recover.
        </Alert>
        <Checkbox
          label="I can reach the router's console if necessary."
          disabled={installing}
          checked={acknowledged}
          onChange={(e) => setAcknowledged(e.target.checked)}
        />
      </Stack>
    </InstantAction>
  )
}
