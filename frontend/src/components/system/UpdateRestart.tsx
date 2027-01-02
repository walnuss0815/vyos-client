import { Alert, Button, Group, Stack, Text, UnstyledButton } from '@mantine/core'
import { IconChevronRight } from '@tabler/icons-react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { checkSameChanges, systemImageChangesQuery } from '../../hooks/useSystemImageChanges'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import type { InstalledImage } from '../../lib/vyosApi'
import { versionWarning } from '../../lib/vyosVersions'
import ImageChanges from './ImageChanges'
import RestartVyos from './RestartVyos'

type RememberedImage = Pick<InstalledImage, 'name'> & Partial<InstalledImage>

interface UpdateRestartProps {
  /** Only the name is known if the app has restarted since the install. */
  installed: RememberedImage
  running: string
  /** What the next reboot starts. */
  next: string | undefined
  onInstallAgain: () => void
  onCancel?: () => void
}

/** What would get lost with a restart into the new image, and the restart. */
export default function UpdateRestart({ installed, running, next, onInstallAgain, onCancel }: UpdateRestartProps) {
  const { name } = installed
  const info = useSystemInfo()
  const { data, isError } = useQuery(systemImageChangesQuery(name))
  const isDifferent = data !== undefined && data.lines.length > 0
  // Otherwise, a new copy could also undo what was set in the new version.
  const isOld = isDifferent && !data.otherVersion
  const warning = versionWarning(running, name)

  return (
    <Stack gap="md">
      <Text size="sm">
        {name} is installed. {next === running && `Until you restart into it here, the router keeps starting ${running}.`}
      </Text>
      {installed.warning && (
        <Alert color="yellow" py="xs">
          {installed.warning}
        </Alert>
      )}
      <Signature installed={installed} />
      {warning && (
        <Alert color="yellow" py="xs">
          {warning}
        </Alert>
      )}
      <ImageChanges name={name} canInstallAgain />
      {(data || isError) && (
        <Group justify="flex-end" gap="xs">
          {onCancel && (
            <Button variant="default" onClick={onCancel}>
              Cancel
            </Button>
          )}
          {(isDifferent || !data) && (
            <Button variant={isOld ? undefined : 'default'} onClick={onInstallAgain}>
              Install again
            </Button>
          )}
          <RestartVyos
            label={`Restart into ${name}`}
            restart={{ from: running, to: name, fromVersion: info.data?.version ?? running }}
            isUnsigned={!installed.signatureValid}
            isSecondary={isOld}
            check={() => checkSameChanges(name, data)}
          >
            {isDifferent && (
              <Alert color="red" py="xs">
                The changes since the install {isOld ? 'are' : 'can be'} missing in {name}.
              </Alert>
            )}
            {data?.unsavedChanges && (
              <Alert color="red" py="xs">
                The changes that aren't saved are lost.
              </Alert>
            )}
            {!data && (
              <Alert color="red" py="xs">
                The configuration couldn't be compared. Changes since the install are missing in {name}.
              </Alert>
            )}
          </RestartVyos>
        </Group>
      )}
    </Stack>
  )
}

/** Whether VyOS has confirmed who made the image, and what the installer said. */
function Signature({ installed: { signatureValid, message } }: { installed: RememberedImage }) {
  const [open, setOpen] = useState(false)
  const output = (
    <Text size="xs" mt="xs" className="whitespace-pre-line wrap-anywhere">
      {message}
    </Text>
  )
  if (signatureValid) {
    return (
      <div>
        <Text size="sm">VyOS has checked its signature: it is valid.</Text>
        <UnstyledButton
          fz="xs"
          mt={4}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1"
        >
          Output of the installer
          <IconChevronRight aria-hidden size={14} className={open ? 'rotate-90' : ''} />
        </UnstyledButton>
        {open && output}
      </div>
    )
  }
  return (
    <Alert
      color="red"
      title={
        signatureValid === undefined
          ? "The app doesn't know whether the signature of this image is valid"
          : "VyOS didn't confirm the signature of this image"
      }
    >
      Somebody else can have made or changed it, and would then control the router. Only start it if you know where it
      comes from.
      {message && output}
    </Alert>
  )
}
