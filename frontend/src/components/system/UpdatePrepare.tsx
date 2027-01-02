import { Alert, Anchor, Button, Checkbox, Group, Stack, Text } from '@mantine/core'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCommitConfirm } from '../../hooks/useSafeApply'
import { systemImageChangesQuery } from '../../hooks/useSystemImageChanges'
import { UPGRADE_FAILURE_PATH, useUpgradeFailureMinutes } from '../../hooks/useUpgradeFailureMinutes'
import { requestErrorText } from '../../lib/api'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import {
  commit,
  deleteSystemImage,
  getSystemImages,
  save,
  setDefaultSystemImage,
  type SystemImage,
} from '../../lib/vyosApi'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import { withCommitMessage } from '../../store/withCommitMessage'
import BusyButton from '../BusyButton'
import LoadError from '../LoadError'
import TextField from '../TextField'
import BackupDownload from './BackupDownload'
import UpdateCheck from './UpdateCheck'
import UnsavedChanges from './UnsavedChanges'

/** VyOS allows 5 to 30. */
const MINUTES = '10'
/** Stopped the install. Has a place of its own, with a button. */
const UNSAVED = 'unsaved'

export interface UpdateTarget {
  address: string
  /** What is there, if it is known. */
  version?: string
  /** The image to delete first, if it isn't known what is at the address. */
  replaces?: string
}

interface UpdatePrepareProps {
  target: UpdateTarget
  images: SystemImage[]
  running: string | undefined
  /** Why the last install has failed. */
  problem?: string
  /** Starts the install, after everything here is done. */
  onInstall: (target: UpdateTarget) => void
  onCancel: () => void
}

/** What has to be settled before the install. Nothing here changes what the
 * next reboot starts. */
export default function UpdatePrepare({ target, images, running = '', problem, onInstall, onCancel }: UpdatePrepareProps) {
  const queryClient = useQueryClient()
  const markSaved = useUnsavedCommitStore((s) => s.markSaved)
  const { blockedReason } = useCommitConfirm(true)
  const [address, setAddress] = useState(target.address)
  /** The last address whose version can be known. */
  const [known, setKnown] = useState(target)
  const [wantsGoBack, setWantsGoBack] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const { minutes, loaded, isError, canBeSet } = useUpgradeFailureMinutes()
  const { data: changes } = useQuery({ ...systemImageChangesQuery(running), enabled: running !== '' })
  const isUnsaved = changes?.unsavedChanges === true
  // VyOS can't install the same version twice.
  const version = address === known.address ? known.version : undefined
  const replaced = version ?? target.replaces
  const existing = images.find(({ name, isRunning }) => name === replaced && !isRunning)

  const isBlocked = isUnsaved || blockedReason !== null
  const message = error ?? problem

  const problems = useRef<HTMLDivElement>(null)
  const installButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // The button is a new one after an install, and can't have the focus while it is off.
    const isLost = document.activeElement === document.body || document.activeElement === installButton.current
    if (message && isLost) (isBlocked ? problems : installButton).current?.focus()
  }, [message, isBlocked])

  async function run() {
    setBusy(true)
    setError(undefined)
    try {
      await install()
    } catch (err) {
      setError(requestErrorText(err))
    } finally {
      setBusy(false)
      void queryClient.invalidateQueries({ queryKey: ['system-images'] })
    }
  }

  async function install() {
    // Again, because saving the way back would also save what somebody else has
    // committed in the meantime.
    if (running && (await queryClient.fetchQuery({ ...systemImageChangesQuery(running), staleTime: 0 })).unsavedChanges) {
      setError(UNSAVED)
      return
    }
    if (canBeSet && wantsGoBack) {
      await withCommitMessage(commit([{ op: 'set', path: UPGRADE_FAILURE_PATH, value: MINUTES }]))
      invalidateConfigQueries(queryClient)
      await save()
      markSaved()
    }
    if (existing) {
      // VyOS doesn't delete the default image, and somebody can have switched it.
      const now = (await getSystemImages()).images.find(({ name }) => name === existing.name)
      if (now?.isDefaultBoot) await setDefaultSystemImage(running)
      if (now) await deleteSystemImage(existing.name)
    }
    onInstall({ address: address.trim(), version, replaces: version ? undefined : target.replaces })
  }

  return (
    <Stack gap="md">
      {target.replaces && !target.address && (
        <>
          <Text size="sm">
            This page doesn't know anymore where {target.replaces} came from. Check for updates to fill in the address,
            or enter it.
          </Text>
          <UpdateCheck
            label="Use this version"
            onInstall={(url, offered) => {
              setKnown({ address: url, version: offered })
              setAddress(url)
            }}
          />
        </>
      )}
      <TextField
        label="Address of the ISO file"
        required
        placeholder="https://example.com/vyos-rolling-latest.iso"
        value={address}
        onChange={setAddress}
      />
      {existing && (
        <Alert color="red" py="xs">
          {existing.name} is installed already. It is deleted first, together with the configuration that is saved in it.
        </Alert>
      )}
      <Text size="sm">
        The new version gets a copy of the saved configuration, of all other files in /config and of the SSH host keys. It
        gets nothing from /home, /root and other folders. Containers keep their images and data.
      </Text>
      <Alert color="red" py="xs">
        Changes that you save after the install are missing in the new version.
      </Alert>
      <section aria-label="Backup">
        <Text size="sm" fw={600} mb={4}>
          Backup (optional)
        </Text>
        <BackupDownload />
      </section>
      <section aria-label="If the new version fails">
        <Text size="sm" fw={600} mb={4}>
          If the new version fails
        </Text>
        {isError && <LoadError>Failed to load the settings of the router.</LoadError>}
        {minutes && (
          <Text size="sm">
            If it can't load the configuration, VyOS goes back to {running} after {minutes} minutes.
          </Text>
        )}
        {canBeSet && (
          <Checkbox
            label={`Go back by itself after ${MINUTES} minutes if it can't load the configuration`}
            description="This is a setting of VyOS. It is committed and saved before the install."
            checked={wantsGoBack}
            onChange={(e) => setWantsGoBack(e.target.checked)}
          />
        )}
        {loaded && !minutes && !canBeSet && (
          <Text size="sm">VyOS doesn't go back by itself if it can't load the configuration.</Text>
        )}
        <Alert color="yellow" py="xs" mt="xs">
          If the new version runs but can't be reached, or doesn't start at all, you need the router's console to go back.
        </Alert>
      </section>
      <Stack gap="xs" ref={problems} tabIndex={-1} className="outline-none empty:hidden">
        {isUnsaved && (
          <UnsavedChanges color="yellow">
            VyOS only copies the saved ones into the new version. Save them, or discard them under{' '}
            <Anchor component={Link} to="/system/power" inherit>
              Power
            </Anchor>
            .
          </UnsavedChanges>
        )}
        {blockedReason && (
          <Alert color="yellow" py="xs">
            {blockedReason}
          </Alert>
        )}
        {message && message !== UNSAVED && (
          <Alert
            color="red"
            title={error ? undefined : 'There was a problem with the install'}
            className="whitespace-pre-line wrap-anywhere"
          >
            {message}
          </Alert>
        )}
        {address.trim() === '' && (
          <Text size="sm" c="dimmed" ta="right">
            Enter the address of the ISO file.
          </Text>
        )}
      </Stack>
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onCancel}>
          Cancel
        </Button>
        <BusyButton
          ref={installButton}
          loading={busy}
          disabled={address.trim() === '' || isBlocked || (!loaded && !isError)}
          onClick={() => void run()}
        >
          Install
        </BusyButton>
      </Group>
    </Stack>
  )
}
