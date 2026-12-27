import { Checkbox, Group, Text } from '@mantine/core'
import { MAX_CONFIRM_SECONDS, MIN_CONFIRM_SECONDS } from '../lib/safeApply'
import TextField from './TextField'

export const SAFE_APPLY_RANGE_MESSAGE = `Safe apply seconds must be between ${MIN_CONFIRM_SECONDS} and ${MAX_CONFIRM_SECONDS}.`

interface Props {
  enabled: boolean
  onEnabledChange: (enabled: boolean) => void
  seconds: number
  onSecondsChange: (seconds: number) => void
  valid: boolean
}

/** Show what happens without a confirmation next to it, see useUndoNotice. */
export default function SafeApplyField({ enabled, onEnabledChange, seconds, onSecondsChange, valid }: Props) {
  return (
    <Group gap="xs" mih={30} wrap="nowrap">
      <Checkbox label="Safe apply" checked={enabled} onChange={(e) => onEnabledChange(e.target.checked)} />
      {enabled && (
        <>
          <TextField
            type="number"
            aria-label="Seconds to confirm"
            min={MIN_CONFIRM_SECONDS}
            max={MAX_CONFIRM_SECONDS}
            w={64}
            value={String(seconds)}
            onChange={(value) => onSecondsChange(Number(value))}
            error={!valid}
          />
          <Text size="xs" c="dimmed">
            sec
          </Text>
        </>
      )}
    </Group>
  )
}
