import { Group, NativeSelect } from '@mantine/core'
import {
  REFRESH_INTERVAL_OPTIONS,
  type RefreshIntervalSeconds,
  useRefreshSettingsStore,
} from '../store/refreshSettings'
import CheckField from './CheckField'

/** Toggle + interval picker for live operational data. One shared,
 * persisted preference for all pages, see store/refreshSettings.ts. */
export default function RefreshControl() {
  const { enabled, intervalSeconds, setEnabled, setIntervalSeconds } = useRefreshSettingsStore()

  return (
    <Group gap="xs" wrap="nowrap" mih={30}>
      <CheckField label="Auto-refresh" value={enabled} onChange={setEnabled} />
      {enabled && (
        <NativeSelect
          aria-label="Auto-refresh interval"
          value={intervalSeconds}
          onChange={(e) => setIntervalSeconds(Number(e.target.value) as RefreshIntervalSeconds)}
          data={REFRESH_INTERVAL_OPTIONS.map((s) => ({ value: String(s), label: `${s}s` }))}
        />
      )}
    </Group>
  )
}
