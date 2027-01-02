import { Alert, Button, Checkbox, Stack } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useCommitConfirm } from '../../hooks/useSafeApply'
import { useUpgradeFailureMinutes } from '../../hooks/useUpgradeFailureMinutes'
import { requestErrorText } from '../../lib/api'
import { getSystemImages, rebootSystem, setDefaultSystemImage } from '../../lib/vyosApi'
import { useVyosUpdateStore, type VyosRestart } from '../../store/vyosUpdate'
import InstantAction from '../InstantAction'

interface RestartVyosProps {
  label: string
  restart: Pick<VyosRestart, 'from' | 'to' | 'fromVersion' | 'undoes'>
  /** Without a proof of its signature, the image needs one more confirmation. */
  isUnsigned?: boolean
  /** Whether another button is the better choice. */
  isSecondary?: boolean
  /** The last look before anything is changed. An error stops it. */
  check?: () => Promise<void>
  /** What gets lost. */
  children?: ReactNode
}

/** The only button of the update that switches the image that the router
 * starts, and restarts it. */
export default function RestartVyos({ label, restart, isUnsigned, isSecondary, check, children }: RestartVyosProps) {
  const queryClient = useQueryClient()
  const { blockedReason } = useCommitConfirm(true)
  const { minutes, loaded } = useUpgradeFailureMinutes()
  const [trusted, setTrusted] = useState(false)
  const { from, to, undoes } = restart

  async function run() {
    try {
      await check?.()
      const { images } = await getSystemImages()
      // VyOS calls it an error if it is the default already.
      if (!images.some(({ name, isDefaultBoot }) => name === to && isDefaultBoot)) await setDefaultSystemImage(to)
    } finally {
      void queryClient.invalidateQueries({ queryKey: ['system-images'] })
    }
    // Before the request: its answer can get lost with the router.
    useVyosUpdateStore.setState({ restart: { ...restart, since: Date.now() } })
    try {
      await rebootSystem()
    } catch (err) {
      const error = requestErrorText(err)
      useVyosUpdateStore.setState((state) => ({ restart: state.restart && { ...state.restart, error } }))
    }
  }

  return (
    <>
      {blockedReason && (
        <Alert color="yellow" py="xs">
          {blockedReason}
        </Alert>
      )}
      <InstantAction
        title={`${label}?`}
        confirmLabel="Restart now"
        danger
        disabled={isUnsigned && !trusted}
        run={run}
        trigger={({ onClick, loading }) => (
          <Button
            variant={undoes || isSecondary ? 'default' : undefined}
            loading={loading}
            disabled={blockedReason !== null}
            onClick={() => {
              setTrusted(false)
              onClick()
            }}
          >
            {label}
          </Button>
        )}
      >
        <Stack gap="sm">
          <span>All connections through the router are interrupted until {to} has started. That takes minutes.</span>
          {children}
          {!undoes && loaded && (
            <span>
              {minutes
                ? `If ${to} can't load the configuration, VyOS goes back to ${from} after ${minutes} minutes.`
                : "VyOS doesn't go back by itself."}{' '}
              If it runs but can't be reached, you need the router's console.
            </span>
          )}
          {isUnsigned && (
            <Checkbox
              label="I trust this image without a valid signature."
              checked={trusted}
              onChange={(e) => setTrusted(e.target.checked)}
            />
          )}
        </Stack>
      </InstantAction>
    </>
  )
}
