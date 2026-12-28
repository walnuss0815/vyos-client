import { Alert, Text } from '@mantine/core'
import type { useSafeApplyInput } from '../hooks/useSafeApply'
import SafeApplyField, { SAFE_APPLY_RANGE_MESSAGE } from './SafeApplyField'

interface SafeApplySettingsProps {
  safeApply: ReturnType<typeof useSafeApplyInput>
  /** What happens without a confirmation, see useUndoNotice. */
  notice?: string
}

/** Safe apply for what replaces the whole configuration at once. */
export default function SafeApplySettings({ safeApply, notice }: SafeApplySettingsProps) {
  return (
    <>
      <div>
        <SafeApplyField
          enabled={safeApply.enabled}
          onEnabledChange={safeApply.setEnabled}
          seconds={safeApply.seconds}
          onSecondsChange={safeApply.setSeconds}
          valid={safeApply.valid}
        />
        {safeApply.enabled && (
          <Text size="xs" c="dimmed">
            {notice}
          </Text>
        )}
      </div>
      {!safeApply.valid && (
        <Alert color="red" py="xs">
          {SAFE_APPLY_RANGE_MESSAGE}
        </Alert>
      )}
    </>
  )
}
