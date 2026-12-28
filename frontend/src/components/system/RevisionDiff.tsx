import { Button, Text } from '@mantine/core'
import { useState } from 'react'
import { MASK_PLACEHOLDER } from '../../lib/masking'
import type { RevisionDiffLine } from '../../lib/vyosApi'
import TextView from '../TextView'

/** Thousands of lines make the page unusable. */
const MAX_LINES = 500

/** The settings that differ between two configurations. */
export default function RevisionDiff({ lines }: { lines: RevisionDiffLine[] }) {
  const [all, setAll] = useState(false)
  const shown = all ? lines : lines.slice(0, MAX_LINES)

  return (
    <div>
      <TextView label="Differences" mah="45dvh" p="xs" className="whitespace-pre-wrap wrap-anywhere">
        {shown.map(({ added, words }, i) => (
          <Text key={i} span inherit display="block" c={added ? 'green' : 'red'} pl="2ch" style={{ textIndent: '-2ch' }}>
            {added ? '+ ' : '- '}
            {words.map(showWord).join(' ')}
          </Text>
        ))}
      </TextView>
      {shown.length < lines.length && (
        <Text component="div" size="xs" c="dimmed" mt={4}>
          Only the first {MAX_LINES} of {lines.length.toLocaleString('en')} lines are shown.{' '}
          <Button variant="subtle" size="compact-xs" onClick={() => setAll(true)}>
            Show all
          </Button>
        </Text>
      )}
      {lines.some(({ words }) => words.includes(MASK_PLACEHOLDER)) && (
        <Text size="xs" c="dimmed" mt={4}>
          Passwords and keys are hidden. If one is listed with - and +, its value is different.
        </Text>
      )}
    </div>
  )
}

function showWord(word: string): string {
  if (word === MASK_PLACEHOLDER) return '(hidden)'
  return word === '' || /\s/.test(word) ? `'${word}'` : word
}
