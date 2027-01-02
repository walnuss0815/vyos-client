import { Group, Text } from '@mantine/core'
import type { UseQueryResult } from '@tanstack/react-query'
import type { RuleHits } from '../lib/vyosApi'
import InfoTooltip from './InfoTooltip'
import LoadButton from './LoadButton'

interface HitsButtonProps {
  query: UseQueryResult<unknown>
  /** What the hits mean. */
  help: string
  disabled?: boolean
}

/** Loads the hits from useRuleHits, and again after that. The (i) follows the button that it explains. */
export function HitsButton({ query, help, disabled }: HitsButtonProps) {
  return (
    <Group gap={4} wrap="nowrap">
      <LoadButton query={query} label="Show hits" error="Failed to load the hits." disabled={disabled} />
      <InfoTooltip text={help} />
    </Group>
  )
}

/** Says below the table that there are no hits. */
export function NoHitsNote({ hits }: { hits: RuleHits | undefined }) {
  if (hits && Object.keys(hits).length > 0) return null
  return (
    <Text size="xs" c="dimmed" mt="xs">
      VyOS returned no hits for these rules.
    </Text>
  )
}
