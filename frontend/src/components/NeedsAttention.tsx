import { Anchor, Button, Paper, Text, VisuallyHidden } from '@mantine/core'
import IconAlertTriangle from '@tabler/icons-react/icons/IconAlertTriangle'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useHints } from '../hooks/useHints'
import type { Hint } from '../lib/hints'
import Section from './Section'

const MAX_HINTS = 8

const ICON_COLORS: Record<Hint['severity'], string> = {
  red: 'text-danger-500',
  yellow: 'text-warning-500',
}

/** What is wrong on the router, with links to where it is shown. Without
 * hints, it doesn't claim that everything is fine. */
export default function NeedsAttention() {
  const { hints, unchecked } = useHints()
  const [expanded, setExpanded] = useState(false)

  // Screen readers hear only what is new, not the list after each refresh.
  const texts = hints.map(({ text }) => text)
  const [known, setKnown] = useState(texts)
  const [news, setNews] = useState('')
  if (texts.join('\n') !== known.join('\n')) {
    setKnown(texts)
    const added = texts.filter((text) => !known.includes(text))
    if (added.length > 0) setNews(`Needs attention: ${added.join(', ')}`)
  }

  const hidden = hints.length - MAX_HINTS

  return (
    <>
      <VisuallyHidden role="status">{news}</VisuallyHidden>
      {hints.length > 0 && (
        <Section title="Needs attention">
          <Paper withBorder px="md" py="xs">
            {/* Safari ignores lists without bullets unless they have the role. */}
            <ul role="list" className="space-y-1">
              {(expanded ? hints : hints.slice(0, MAX_HINTS)).map(({ text, to, severity }) => (
                <li key={text} className="flex gap-2">
                  <IconAlertTriangle aria-hidden size={16} className={`mt-0.5 shrink-0 ${ICON_COLORS[severity]}`} />
                  <Anchor component={Link} to={to} size="sm" style={{ overflowWrap: 'anywhere' }}>
                    {text}
                  </Anchor>
                </li>
              ))}
            </ul>
            {hidden > 0 && (
              <Button variant="subtle" size="compact-xs" mt={4} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Show fewer' : `and ${hidden} more`}
              </Button>
            )}
          </Paper>
        </Section>
      )}
      {unchecked.length > 0 && (
        <Text size="xs" c="dimmed" mb="md">
          Some states could not be checked: {unchecked.join(', ')}.
        </Text>
      )}
    </>
  )
}
