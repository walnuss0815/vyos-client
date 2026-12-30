import { SimpleGrid } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import { fieldOf, type HasField } from '../../lib/formFields'
import type { VrrpGarp } from '../../lib/haVrrpForm'
import TextField from '../TextField'

function garpIntervalError(input: string) {
  const value = input.trim()
  if (value === '' || (/^\d*\.?\d+$/.test(value) && Number(value) <= 1000)) return
  return 'Enter a number from 0 to 1000, like 0.5.'
}

interface VrrpGarpFieldsProps {
  values: VrrpGarp
  onChange: (values: Partial<VrrpGarp>) => void
  hasField: HasField
  /** How these values and those of the other place go together. */
  hint: string
}

/** The gratuitous ARP messages of a group, or of all of them. */
export default function VrrpGarpFields({ values, onChange, hasField, hint }: VrrpGarpFieldsProps) {
  const field = fieldOf<VrrpGarp>({ values, update: (key, value) => onChange({ [key]: value }), hasField })

  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="Interval (seconds)"
        inputMode="decimal"
        placeholder="0"
        {...field('garpInterval')}
        error={garpIntervalError(values.garpInterval)}
        hint={`The pause between two messages. They tell the network which router has the virtual addresses. ${hint}`}
      />
      <TextField
        label="Second round after (seconds)"
        inputMode="numeric"
        placeholder="5"
        {...field('garpDelay')}
        error={numberError(values.garpDelay, 1, 1000)}
        hint="The time between becoming master and sending the messages again."
      />
      <TextField
        label="Messages in each round"
        inputMode="numeric"
        placeholder="5"
        {...field('garpRepeat')}
        error={numberError(values.garpRepeat, 1, 255)}
      />
      <TextField
        label="Refresh interval (seconds)"
        inputMode="numeric"
        placeholder="5"
        {...field('garpRefresh')}
        error={numberError(values.garpRefresh, 1, 255)}
        hint="How often the master repeats the messages while nothing changes."
      />
      <TextField
        label="Messages in each refresh"
        inputMode="numeric"
        placeholder="1"
        {...field('garpRefreshRepeat')}
        error={numberError(values.garpRefreshRepeat, 1, 255)}
      />
    </SimpleGrid>
  )
}
