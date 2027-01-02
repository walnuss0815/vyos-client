import { SimpleGrid } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import { nextQosPrecedence, thresholdError, type QosPrecedence } from '../../lib/qosPolicyForm'
import EntriesField from '../EntriesField'
import TextField from '../TextField'

interface QosPrecedenceFieldsProps {
  value: QosPrecedence[]
  onChange: (value: QosPrecedence[]) => void
}

/** When a policy of the type random-detect drops packets of which importance. */
export default function QosPrecedenceFields({ value: entries, onChange }: QosPrecedenceFieldsProps) {
  return (
    <EntriesField
      legend="Packets by importance"
      entryName="precedence"
      entries={entries}
      onChange={onChange}
      blank={() => nextQosPrecedence(entries)}
    >
      {(entry, change, isNew) => {
        const number = (
          key: Exclude<keyof QosPrecedence, 'number'>,
          label: string,
          placeholder: string,
          [from, to]: [number, number],
          hint?: string,
        ) => (
          <TextField
            label={label}
            inputMode="numeric"
            placeholder={placeholder}
            value={entry[key]}
            onChange={(value) => change({ [key]: value })}
            error={numberError(entry[key], from, to) ?? (key === 'maxThreshold' ? thresholdError(entry) : undefined)}
            hint={hint}
          />
        )
        return (
          <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
            <TextField
              label="IP precedence"
              inputMode="numeric"
              locked={!isNew}
              value={entry.number}
              onChange={(value) => change({ number: value })}
              error={
                (!/^[0-7]$/.test(entry.number.trim()) && 'Enter a number from 0 to 7.') ||
                (entries.filter((other) => other.number.trim() === entry.number.trim()).length > 1 &&
                  'Already in the list. Enter another one.')
              }
              hint="The first three bits of the DSCP: 0 is normal traffic, 5 is voice, and 7 the most important. Those without an entry use the defaults."
            />
            {number('minThreshold', 'Drop from (packets)', 'automatic', [0, 4096], 'Below this queue length, nothing is dropped. The default is higher for more important packets.')}
            {number('maxThreshold', 'Drop most at (packets)', '18', [0, 4096], 'Above this queue length, everything is dropped.')}
            {number('markProbability', 'One packet of', '10', [1, 4294967295], 'How many packets are dropped at most: one of this many.')}
            {number('averagePacket', 'Average packet (bytes)', '1024', [16, 10240])}
            {number('queueLimit', 'Queue length (packets)', 'automatic', [1, 4294967295])}
          </SimpleGrid>
        )
      }}
    </EntriesField>
  )
}
