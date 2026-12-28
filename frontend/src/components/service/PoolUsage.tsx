import { Progress, Stack, Text } from '@mantine/core'
import type { PoolUtilization } from '../../lib/dhcpPoolUtilization'

/** How full the ranges of a DHCP network are. */
export default function PoolUsage({ size, leased, usagePercent }: PoolUtilization) {
  return (
    <Stack gap={2} maw={220}>
      <Text size="xs" span>
        {leased} of {size} leased ({usagePercent}%)
      </Text>
      <Progress
        aria-hidden
        size="sm"
        value={usagePercent}
        color={usagePercent >= 90 ? 'red' : usagePercent >= 70 ? 'yellow.5' : 'green'}
      />
    </Stack>
  )
}
