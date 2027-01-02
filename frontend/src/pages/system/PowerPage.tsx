import { Alert, Button, Group, Paper, Stack, Title } from '@mantine/core'
import { useId, useState, type ReactNode } from 'react'
import InfoTooltip from '../../components/InfoTooltip'
import InstantAction from '../../components/InstantAction'
import TextField from '../../components/TextField'
import { useCommitConfirm } from '../../hooks/useSafeApply'
import { useInstallBlocksRestart, useSystemImages } from '../../hooks/useSystemImages'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { useUndoNotice } from '../../hooks/useUndoNotice'
import { groupChanges } from '../../lib/describeChanges'
import { poweroffSystem, rebootSystem, rollback, save } from '../../lib/vyosApi'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'

// Not configurable, and always on: the saved configuration can be the
// broken one, see store/unsavedCommit.ts.
const ROLLBACK_CONFIRM_SECONDS = 90

/** Actions that VyOS runs at once. Save and Rollback are also here because
 * the commit bar only offers them for commits made with this app. */
export default function PowerPage() {
  return (
    <Stack gap="md">
      <SaveCard />
      <RollbackCard />
      <RebootCard />
      <PoweroffCard />
    </Stack>
  )
}

interface CardProps {
  title: string
  help: string
  action: ReactNode
  children?: ReactNode
}

function Card({ title, help, action, children }: CardProps) {
  const id = useId()
  return (
    <Paper withBorder p="md" component="section" aria-labelledby={id}>
      <Group justify="space-between" align="flex-start">
        <Stack gap={6} className="min-w-0 flex-1 basis-64">
          <Group gap={6} wrap="nowrap">
            <Title order={2} size="h5" id={id}>
              {title}
            </Title>
            <InfoTooltip text={help} />
          </Group>
          {children}
        </Stack>
        {action}
      </Group>
    </Paper>
  )
}

function Notice({ color, children }: { color: 'green' | 'yellow' | 'red'; children: ReactNode }) {
  return (
    <Alert color={color} py="xs" role={color === 'red' ? 'alert' : 'status'}>
      {children}
    </Alert>
  )
}

function UnsavedWarning() {
  const unsaved = useUnsavedCommitStore((s) => groupChanges(s.committedChanges).length)
  if (unsaved === 0) return null
  return (
    <Notice color="red">
      {unsaved} committed change{unsaved === 1 ? " isn't" : "s aren't"} saved and will be lost.
    </Notice>
  )
}

function NextVersionNote() {
  const { data } = useSystemImages()
  const running = data?.images.find((image) => image.isRunning)
  const next = data?.images.find((image) => image.isDefaultBoot)
  if (!running || !next || running.name === next.name) return null
  return (
    <Notice color="yellow">
      The router runs {running.name} now, and starts {next.name} next. You can change that under System &gt; Images.
    </Notice>
  )
}

function InstallNote() {
  if (!useInstallBlocksRestart()) return null
  return <Notice color="yellow">VyOS is installing an image. Wait until it is finished, which takes minutes.</Notice>
}

function SaveCard() {
  const markSaved = useUnsavedCommitStore((s) => s.markSaved)
  // Saving an unconfirmed change would keep it across the reboot that undoes it.
  const { blockedReason } = useCommitConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState(false)

  async function handleSave() {
    setBusy(true)
    setError(undefined)
    setDone(false)
    try {
      await save()
      markSaved()
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save the configuration.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title="Save configuration"
      help="Keeps the running configuration across a reboot, also what was committed outside of this app."
      action={
        <Button variant="default" loading={busy} disabled={blockedReason !== null} onClick={() => void handleSave()}>
          Save now
        </Button>
      }
    >
      <UnsavedWarning />
      {blockedReason && <Notice color="yellow">{blockedReason}</Notice>}
      {done && <Notice color="green">Configuration saved.</Notice>}
      {error && <Notice color="red">{error}</Notice>}
    </Card>
  )
}

function RollbackCard() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState(false)
  const confirm = useCommitConfirm()
  const undoNotice = useUndoNotice('rollback')

  async function runRollback() {
    setDone(false)
    setError(undefined)
    const outcome = await confirm.apply(rollback(ROLLBACK_CONFIRM_SECONDS), ROLLBACK_CONFIRM_SECONDS, {
      kind: 'rollback',
      changes: [],
      alsoSave: false,
    })
    setDone(outcome === 'applied')
  }

  async function handleKeep() {
    setBusy(true)
    setError(undefined)
    try {
      setDone((await confirm.keep()) !== 'lost')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm the rollback.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title="Rollback"
      help="Goes back to the last saved configuration, also from what was committed outside of this app."
      action={
        confirm.active ? (
          <Button color="green" loading={busy} onClick={() => void handleKeep()}>
            Keep this rollback
          </Button>
        ) : (
          <InstantAction
            title="Roll back to the saved configuration?"
            confirmLabel="Roll back"
            danger
            run={runRollback}
            trigger={({ onClick, loading }) => (
              <Button variant="default" onClick={onClick} loading={loading} disabled={confirm.blockedReason !== null}>
                Roll back
              </Button>
            )}
          >
            Everything that was committed but not saved is discarded. You then have {ROLLBACK_CONFIRM_SECONDS} seconds
            to confirm the result. {undoNotice?.text}
            {confirm.unanswered && <Notice color="yellow">{confirm.unanswered}</Notice>}
          </InstantAction>
        )
      }
    >
      {confirm.active && (
        <Notice color="yellow">
          Keep this rollback? {undoNotice?.text} ({confirm.secondsLeft}s&nbsp;left)
        </Notice>
      )}
      {confirm.active && confirm.unanswered && <Notice color="yellow">{confirm.unanswered}</Notice>}
      {confirm.blockedReason && !confirm.active && <Notice color="yellow">{confirm.blockedReason}</Notice>}
      {done && <Notice color="green">Rolled back to the last saved configuration.</Notice>}
      {error && <Notice color="red">{error}</Notice>}
    </Card>
  )
}

function RebootCard() {
  const [done, setDone] = useState(false)
  const isInstalling = useInstallBlocksRestart()

  return (
    <Card
      title="Reboot"
      help="Restarts the router. Only the saved configuration survives."
      action={
        !done && (
          <InstantAction
            title="Reboot the router?"
            confirmLabel="Reboot now"
            danger
            disabled={isInstalling}
            run={async () => {
              await rebootSystem()
              setDone(true)
            }}
            trigger={(props) => (
              <Button variant="default" {...props}>
                Reboot
              </Button>
            )}
          >
            <Stack gap="xs">
              All connections through the router are interrupted until it has started again.
              <InstallNote />
              <NextVersionNote />
              <UnsavedWarning />
            </Stack>
          </InstantAction>
        )
      }
    >
      {done && <Notice color="green">The router is restarting. You will lose the connection to it shortly.</Notice>}
    </Card>
  )
}

function PoweroffCard() {
  const hostname = useSystemInfo().data?.hostname ?? ''
  const isInstalling = useInstallBlocksRestart()
  const [typed, setTyped] = useState('')
  const [done, setDone] = useState(false)

  return (
    <Card
      title="Power off"
      help="Shuts the router down. This app can't switch it on again."
      action={
        !done && (
          <InstantAction
            title="Power off the router?"
            confirmLabel="Power off now"
            danger
            hasField
            disabled={isInstalling || hostname === '' || typed !== hostname}
            run={async () => {
              await poweroffSystem()
              setDone(true)
            }}
            trigger={({ onClick, loading }) => (
              <Button
                variant="default"
                loading={loading}
                onClick={() => {
                  setTyped('')
                  onClick()
                }}
              >
                Power off
              </Button>
            )}
          >
            <Stack gap="xs">
              <Alert color="red" py="xs">
                This app can't switch the router on again. You need access to the device itself or a remote power
                control.
              </Alert>
              <InstallNote />
              <NextVersionNote />
              <UnsavedWarning />
              <TextField
                label="Host name of the router"
                data-autofocus
                description={hostname ? `Enter ${hostname} to confirm.` : 'The host name could not be loaded.'}
                value={typed}
                onChange={setTyped}
              />
            </Stack>
          </InstantAction>
        )
      }
    >
      {done && <Notice color="green">The router is shutting down. You will lose the connection to it shortly.</Notice>}
    </Card>
  )
}
