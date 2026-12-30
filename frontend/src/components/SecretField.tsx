import { Button, Group, Text } from '@mantine/core'
import { useState } from 'react'
import type { Secret } from '../lib/configOps'
import { revealValue } from '../lib/vyosApi'
import { hasPendingSet, usePendingChangesStore } from '../store/pendingChanges'
import TextField, { type TextFieldProps } from './TextField'

interface SecretFieldProps extends Omit<TextFieldProps, 'value' | 'onChange' | 'type'> {
  label: string
  value: Secret
  onChange: (value: Secret) => void
  /** Whether it will have a value after the commit. */
  isSet: boolean
  /** The full config path of the value. */
  path: string[]
  /** Offers to show the current value. The backend writes that to its log. */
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
  const [revealed, setRevealed] = useState<{ value?: string; error?: string }>()
  const [revealing, setRevealing] = useState(false)
  const removed = value === null
  if (hidden) return null

  async function reveal() {
    setRevealing(true)
    try {
      setRevealed(await revealValue(path))
    } catch (err) {
      setRevealed({ error: err instanceof Error ? err.message : 'Failed to load the value.' })
    } finally {
      setRevealing(false)
    }
  }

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
              aria-label={`${revealed ? 'Hide' : 'Reveal'} ${props.label}`}
              loading={revealing}
              onClick={() => (revealed ? setRevealed(undefined) : void reveal())}
            >
              {revealed ? 'Hide' : 'Reveal'}
            </Button>
          )}
        </Group>
      )}
      {revealed && (
        <Text size="xs" role="status" c={revealed.error ? 'var(--mantine-color-error)' : 'dimmed'}>
          {revealed.error ?? (
            <>
              On the router:{' '}
              <Text span inherit ff="monospace" style={{ overflowWrap: 'anywhere' }}>
                {revealed.value}
              </Text>
            </>
          )}
        </Text>
      )}
    </div>
  )
}
