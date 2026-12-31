import { Alert, Anchor, Button, Group, Paper, Stack, Text, Title } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import InstantAction from '../../components/InstantAction'
import TextField from '../../components/TextField'
import { useCommitConfirm } from '../../hooks/useSafeApply'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { useUndoNotice } from '../../hooks/useUndoNotice'
import { groupChanges } from '../../lib/describeChanges'
import { invalidateConfigQueries } from '../../lib/invalidateConfigQueries'
import { poweroffSystem, rebootSystem, rollback, save } from '../../lib/vyosApi'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import { withCommitMessage } from '../../store/withCommitMessage'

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
      <Text size="xs" c="dimmed">
        An{' '}
        <Anchor component={Link} to="/config-tree" inherit>
          export from the Config Tree page
        </Anchor>{' '}
        can't be used to restore the router: passwords and keys are masked in it. For that, there is a{' '}
        <Anchor component={Link} to="/system/backup" inherit>
          full backup
        </Anchor>
        .
      </Text>
    </Stack>
  )
}

function Card({ title, action, children }: { title: string; action: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <Paper withBorder p="md" component="section" aria-labelledby={id}>
      <Group justify="space-between" align="flex-start">
        <Stack gap={6} className="min-w-0 flex-1 basis-64">
          <Title order={2} size="h5" id={id}>
            {title}
          </Title>
          {children}
        </Stack>
        {action}
      </Group>
    </Paper>
  )
}

const Info = ({ children }: { children: ReactNode }) => (
  <Text size="sm" c="dimmed">
    {children}
  </Text>
)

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
    <Notice color="yellow">
      {unsaved} committed change{unsaved === 1 ? " isn't" : "s aren't"} saved and will be lost.
    </Notice>
  )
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
      action={
        <Button variant="default" loading={busy} disabled={blockedReason !== null} onClick={() => void handleSave()}>
          Save now
        </Button>
      }
    >
      <Info>Keeps the running configuration across a reboot, also what was committed outside of this app.</Info>
      {blockedReason && <Notice color="yellow">{blockedReason}</Notice>}
      {done && <Notice color="green">Configuration saved.</Notice>}
      {error && <Notice color="red">{error}</Notice>}
    </Card>
  )
}

function RollbackCard() {
  const queryClient = useQueryClient()
  const markSaved = useUnsavedCommitStore((s) => s.markSaved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState(false)
  const confirm = useCommitConfirm()
  const undoNotice = useUndoNotice('rollback')

  async function runRollback() {
    setDone(false)
    setError(undefined)
    try {
      const result = await withCommitMessage(rollback(ROLLBACK_CONFIRM_SECONDS))
      if (result.pendingConfirm) {
        confirm.start(result, ROLLBACK_CONFIRM_SECONDS, { kind: 'rollback', changes: [], alsoSave: false })
      } else {
        markSaved()
        invalidateConfigQueries(queryClient)
        setDone(true)
      }
    } catch (err) {
      // The dialog that shows other errors would cover the commit bar.
      if (!confirm.startFailed(err, 'rollback')) throw err
    }
  }

  async function handleKeep() {
    setBusy(true)
    setError(undefined)
    try {
      await confirm.keep()
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm the rollback.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title="Rollback"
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
              <Button
                variant="outline"
                color="red"
                onClick={onClick}
                loading={loading}
                disabled={confirm.blockedReason !== null}
              >
                Rollback
              </Button>
            )}
          >
            Everything that was committed but not saved is discarded. You then have {ROLLBACK_CONFIRM_SECONDS} seconds
            to confirm the result. {undoNotice?.text}
          </InstantAction>
        )
      }
    >
      <Info>
        Goes back to the last saved configuration. Everything that was committed since then is lost, also what was
        committed outside of this app.
      </Info>
      {confirm.active && (
        <Notice color="yellow">
          Keep this rollback? {undoNotice?.text} ({confirm.secondsLeft}s&nbsp;left)
        </Notice>
      )}
      {confirm.blockedReason && !confirm.active && <Notice color="yellow">{confirm.blockedReason}</Notice>}
      {done && <Notice color="green">Rolled back to the last saved configuration.</Notice>}
      {error && <Notice color="red">{error}</Notice>}
    </Card>
  )
}

function RebootCard() {
  const [done, setDone] = useState(false)

  return (
    <Card
      title="Reboot"
      action={
        !done && (
          <InstantAction
            title="Reboot the router?"
            confirmLabel="Reboot now"
            danger
            run={async () => {
              await rebootSystem()
              setDone(true)
            }}
            trigger={(props) => (
              <Button variant="outline" color="red" {...props}>
                Reboot
              </Button>
            )}
          >
            <Stack gap="xs">
              All connections through the router are interrupted until it has started again.
              <UnsavedWarning />
            </Stack>
          </InstantAction>
        )
      }
    >
      <Info>Restarts the router at once. Only the saved configuration survives.</Info>
      <UnsavedWarning />
      {done && <Notice color="green">The router is restarting. You will lose the connection to it shortly.</Notice>}
    </Card>
  )
}

function PoweroffCard() {
  const hostname = useSystemInfo().data?.hostname ?? ''
  const [typed, setTyped] = useState('')
  const [done, setDone] = useState(false)

  return (
    <Card
      title="Power off"
      action={
        !done && (
          <InstantAction
            title="Power off the router?"
            confirmLabel="Power off now"
            danger
            disabled={hostname === '' || typed !== hostname}
            run={async () => {
              await poweroffSystem()
              setDone(true)
            }}
            trigger={({ onClick, loading }) => (
              <Button
                color="red"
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
              <UnsavedWarning />
              <TextField
                label="Host name of the router"
                description={hostname ? `Enter ${hostname} to confirm.` : 'The host name could not be loaded.'}
                value={typed}
                onChange={setTyped}
              />
            </Stack>
          </InstantAction>
        )
      }
    >
      <Info>
        Shuts the router down at once. To switch it on again, you need access to the device itself or a remote power
        control.
      </Info>
      <UnsavedWarning />
      {done && <Notice color="green">The router is shutting down. You will lose the connection to it shortly.</Notice>}
    </Card>
  )
}
