import { Alert, Checkbox, Stack } from '@mantine/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { checkSameChanges, systemImageChangesQuery } from '../../hooks/useSystemImageChanges'
import { setDefaultSystemImage, type SystemImage } from '../../lib/vyosApi'
import { useVyosUpdateStore } from '../../store/vyosUpdate'
import InstantAction from '../InstantAction'
import RowAction from '../RowAction'
import ImageChanges from './ImageChanges'

interface SetDefaultImageProps {
  image: SystemImage
  /** Whether VyOS has confirmed its signature, as far as the app knows. */
  signatureValid: boolean
  disabled: boolean
}

/** Chooses what the next reboot starts. Another image than the running one needs
 * the same look at it as a restart into it. */
export default function SetDefaultImage({ image, signatureValid, disabled }: SetDefaultImageProps) {
  const { name, isRunning } = image
  const queryClient = useQueryClient()
  const [trusted, setTrusted] = useState(false)
  // Only reads what ImageChanges loads, while the dialog is open.
  const { data, isError } = useQuery({ ...systemImageChangesQuery(name), enabled: false })
  const needsTrust = !isRunning && !signatureValid
  const isCompared = isRunning || data !== undefined || isError

  async function run() {
    if (!isRunning) await checkSameChanges(name, data)
    await setDefaultSystemImage(name)
    useVyosUpdateStore.setState(({ restart }) => ({
      restart: restart && { ...restart, switched: name === restart.from },
    }))
    await queryClient.invalidateQueries({ queryKey: ['system-images'] })
  }

  return (
    <InstantAction
      title={`Set image ${name} as default boot?`}
      confirmLabel="Set as default boot"
      disabled={!isCompared || (needsTrust && !trusted)}
      run={run}
      trigger={({ onClick, loading }) => (
        <RowAction
          kind="default"
          label="Set as default boot"
          target={`image ${name}`}
          disabled={disabled}
          loading={loading}
          onClick={() => {
            setTrusted(false)
            onClick()
          }}
        />
      )}
    >
      <Stack gap="sm">
        <span>
          The router starts this image from the next reboot on. Each image has its own saved configuration, so an older
          image can start with older settings and passwords.
        </span>
        {!isRunning && <ImageChanges name={name} />}
        {needsTrust && (
          <>
            <Alert color="red" py="xs">
              The app doesn't know whether the signature of {name} is valid. Somebody else can have made or changed the
              image, and would then control the router.
            </Alert>
            <Checkbox
              label="I trust this image without a valid signature."
              checked={trusted}
              onChange={(e) => setTrusted(e.target.checked)}
            />
          </>
        )}
      </Stack>
    </InstantAction>
  )
}
