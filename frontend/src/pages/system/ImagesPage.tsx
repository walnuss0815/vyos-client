import { Alert, Anchor, Badge, Code, Stack } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import DataTable, { type Column } from '../../components/DataTable'
import InstantAction from '../../components/InstantAction'
import LoadState from '../../components/LoadState'
import RowAction from '../../components/RowAction'
import Section from '../../components/Section'
import SetDefaultImage from '../../components/system/SetDefaultImage'
import SystemUpdates from '../../components/system/SystemUpdates'
import UpdateCheck from '../../components/system/UpdateCheck'
import VyosUpdate from '../../components/system/VyosUpdate'
import { useSystemImages } from '../../hooks/useSystemImages'
import { deleteSystemImage, type SystemImage } from '../../lib/vyosApi'
import { useVyosUpdateStore } from '../../store/vyosUpdate'

const columns: Column<SystemImage>[] = [{ label: 'Name', render: (image) => image.name, mono: true }]

/** The VyOS releases installed on the router, not the images of containers, and
 * the update to another one. Everything here happens at once, without a commit. */
export default function ImagesPage() {
  const { data, isError } = useSystemImages()
  const images = data?.images ?? []
  const isInstalling = data?.install?.running === true
  const queryClient = useQueryClient()
  const restart = useVyosUpdateStore((s) => s.restart)
  /** `since` of the restart that the router didn't make. */
  const [refused, setRefused] = useState<number>()
  // Nothing else can be loaded then.
  const isRestarting = restart !== null && !restart.done && restart.since !== refused

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['system-images'] })

  const running = images.find((image) => image.isRunning)
  const next = images.find((image) => image.isDefaultBoot)
  const installed = data?.install?.result
  const verified = installed?.signatureValid ? installed.name : undefined

  const isLive = data !== undefined && !running && !isInstalling && restart === null
  const update = isLive ? (
    <Section title="Update VyOS">
      <Stack gap="sm" className="max-w-form">
        <Alert color="yellow" title="A live system can't be updated">
          VyOS doesn't say which image is running, as on a router that was started from the installation medium. Install
          it to a disk first, with the command <Code>install image</Code> on its console.
        </Alert>
        <UpdateCheck />
      </Stack>
    </Section>
  ) : (
    <VyosUpdate
      images={images}
      install={data?.install ?? null}
      refused={restart !== null && restart.since === refused}
      onRefused={() => setRefused(restart?.since)}
    />
  )
  return (
    <>
      <LoadState loaded={isRestarting || data !== undefined} isError={isError && !isRestarting} error="Failed to load system images.">
        {update}
        {!isRestarting && (
          <Section title="Installed images">
            {running && next && running.name !== next.name && !isInstalling && (
              <Alert color="yellow" py="xs" mb="xs">
                The router still runs {running.name}. It starts {next.name} with the next reboot, even an unplanned one.{' '}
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
                    <SetDefaultImage
                      image={image}
                      signatureValid={verified === image.name}
                      disabled={isInstalling}
                    />
                    {!image.isRunning && (
                      <InstantAction
                        title={`Delete image ${image.name}?`}
                        confirmLabel="Delete"
                        danger
                        run={async () => {
                          await deleteSystemImage(image.name)
                          await refresh()
                        }}
                        trigger={(props) => (
                          <RowAction kind="delete" target={`image ${image.name}`} disabled={isInstalling} {...props} />
                        )}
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
          </Section>
        )}
      </LoadState>
      {!isRestarting && <SystemUpdates />}
    </>
  )
}
