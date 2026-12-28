import { Alert, Badge, Button, Group, Paper, Stack, Text } from '@mantine/core'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import type { Queued } from '../lib/queuedRows'
import { queueChanges, toggleDeletion } from '../store/pendingChanges'
import Modal from './Modal'
import QueuedBadge from './QueuedBadge'

interface ServiceSwitchProps {
  /** Such as "mDNS repeater". */
  name: string
  /** The full config path of the service's own node. */
  path: string[]
  /** From queuedConfig's `node`. Can only be paused if it has `disabled`,
   * for services with a `disable` option. */
  service: Queued<{ enabled: boolean; disabled?: boolean }>
  /** The SettingsForm or FormDrawer to switch it on, if VyOS doesn't accept
   * the service without settings. */
  start?: (onClose: () => void) => ReactNode
  /** What else stops working without the service, such as access to this app. */
  warning?: string
  /** What to show below while the service is on or paused. */
  children?: ReactNode
}

/** Shows whether a service is on, and switches it on, pauses or removes it.
 * On a page with several, the last word of the `path` after a # in the address
 * scrolls to this one. */
export default function ServiceSwitch({ name, path, service, start, warning, children }: ServiceSwitchProps) {
  const [starting, setStarting] = useState(false)
  const [asking, setAsking] = useState(false)

  const panel = useRef<HTMLDivElement>(null)
  const { hash } = useLocation()
  const isTarget = hash === `#${path.at(-1)}`
  useEffect(() => {
    if (isTarget) panel.current?.scrollIntoView()
  }, [isTarget])

  const { enabled, disabled, queued } = service
  const disablePath = [...path, 'disable']

  function onSwitchOn() {
    if (start) setStarting(true)
    else queueChanges([{ op: 'set', path }], { kind: 'new', text: name })
  }

  return (
    <Stack gap="md">
      <Paper ref={panel} withBorder px="md" py="xs" role="group" aria-label={name} className="scroll-mt-16 lg:scroll-mt-2">
        <Group justify="space-between" gap="xs">
          <Group gap="xs">
            <Text size="sm" fw={600}>
              {name}
            </Text>
            <ServiceState enabled={enabled} paused={disabled} />
            {queued && <QueuedBadge kind={queued} />}
          </Group>
          <Group gap="xs">
            {enabled && disabled !== undefined && (
              <Button
                variant="default"
                aria-label={`${disabled ? 'Resume' : 'Pause'} ${name}`}
                onClick={() =>
                  queueChanges([{ op: disabled ? 'delete' : 'set', path: disablePath }], {
                    kind: 'changed',
                    text: `${name}: ${disabled ? 'resume' : 'pause'}`,
                  })
                }
              >
                {disabled ? 'Resume' : 'Pause'}
              </Button>
            )}
            {enabled && (
              <Button variant="subtle" color="red" aria-label={`Remove ${name}`} onClick={() => setAsking(true)}>
                Remove
              </Button>
            )}
            {queued === 'deleted' && (
              <Button
                variant="default"
                aria-label={`Restore ${name}`}
                onClick={() => toggleDeletion(queued, path, name)}
              >
                Restore
              </Button>
            )}
            {!enabled && queued !== 'deleted' && (
              <Button aria-label={`Switch on ${name}`} onClick={onSwitchOn}>
                Switch on
              </Button>
            )}
          </Group>
        </Group>
      </Paper>

      {enabled ? children : starting && start?.(() => setStarting(false))}

      {asking && (
        <Modal
          title={`Remove ${name}?`}
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button variant="default" data-autofocus onClick={() => setAsking(false)}>
                Cancel
              </Button>
              <Button
                color="red"
                onClick={() => {
                  setAsking(false)
                  toggleDeletion(queued, path, name)
                }}
              >
                Remove
              </Button>
            </>
          }
        >
          <Stack gap="xs">
            {warning && <Alert color="red">{warning}</Alert>}
            <span>
              {queued === 'new'
                ? 'It is not committed yet. What you queued for it will be dropped.'
                : 'All its settings will be deleted with the next commit.'}
              {disabled === false && ' To keep them, pause it instead.'}
            </span>
          </Stack>
        </Modal>
      )}
    </Stack>
  )
}

interface ServiceStateProps {
  enabled: boolean
  paused?: boolean
  words?: { on: string; off: string }
}

export function ServiceState({ enabled, paused, words = { on: 'On', off: 'Off' } }: ServiceStateProps) {
  if (!enabled) return <Badge color="gray">{words.off}</Badge>
  return paused ? <Badge color="yellow">Paused</Badge> : <Badge color="green">{words.on}</Badge>
}
