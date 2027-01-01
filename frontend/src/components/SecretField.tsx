import { Button, Group, Text } from '@mantine/core'
import { useState } from 'react'
import { useRevealed } from '../hooks/useRevealed'
import type { Secret } from '../lib/configOps'
import { hasPendingSet, usePendingChangesStore } from '../store/pendingChanges'
import RevealDialog from './RevealDialog'
import TextField, { type TextFieldProps } from './TextField'

export interface SecretFieldProps extends Omit<TextFieldProps, 'value' | 'onChange' | 'type'> {
  label: string
  value: Secret
  onChange: (value: Secret) => void
  /** Whether it will have a value after the commit. */
  isSet: boolean
  /** The full config path of the value. */
  path: string[]
  /** Offers to show the current value, after asking for the password. The
   * backend writes that to its log. */
  revealable?: boolean
  /** Shows what is typed. For a value that is no secret, and is only masked
   * because of its name in the configuration. */
  readable?: boolean
}

/** A form field for a password or key. The current value is never in the
 * form: it can only be replaced or, unless it is `required`, removed. */
export default function SecretField({
  value,
  onChange,
  isSet,
  path,
  revealable,
  readable,
  disabled,
  placeholder,
  hidden,
  ...props
}: SecretFieldProps) {
  const queued = usePendingChangesStore((s) => hasPendingSet(s.changes, path))
  const { revealed, setRevealed } = useRevealed(path)
  const [asking, setAsking] = useState(false)
  const removed = value === null
  if (hidden) return null

  function currentState() {
    if (removed) return 'Will be removed'
    if (isSet) return queued ? 'New value queued, leave blank to keep' : 'Set, leave blank to keep'
    return placeholder
  }

  return (
    <div>
      <TextField
        {...props}
        type={readable ? 'text' : 'password'}
        // Browsers ignore "off" for passwords and fill in the login's.
        autoComplete="new-password"
        value={value ?? ''}
        onChange={(text) => onChange(text === '' ? undefined : text)}
        disabled={disabled}
        // Not `disabled`, so that a failed submit can focus it.
        readOnly={removed}
        variant={removed ? 'filled' : undefined}
        placeholder={currentState()}
      />
      {isSet && !disabled && (
        <Group gap={4} mt={2}>
          {!props.required && (
            <Button
              variant="subtle"
              size="compact-xs"
              aria-label={`${removed ? 'Keep' : 'Remove'} ${props.label}`}
              onClick={() => onChange(removed ? undefined : null)}
            >
              {removed ? 'Keep' : 'Remove'}
            </Button>
          )}
          {/* The backend only knows the value on the router. */}
          {revealable && !queued && (
            <Button
              variant="subtle"
              size="compact-xs"
              aria-label={`${revealed === undefined ? 'Reveal' : 'Hide'} ${props.label}`}
              onClick={() => (revealed === undefined ? setAsking(true) : setRevealed(undefined))}
            >
              {revealed === undefined ? 'Reveal' : 'Hide'}
            </Button>
          )}
        </Group>
      )}
      {revealed !== undefined && (
        <Text size="xs" role="status" c="dimmed">
          On the router:{' '}
          <Text span inherit ff="monospace" style={{ overflowWrap: 'anywhere' }}>
            {revealed}
          </Text>
        </Text>
      )}
      {asking && <RevealDialog path={path} onRevealed={setRevealed} onClose={() => setAsking(false)} />}
    </div>
  )
}
