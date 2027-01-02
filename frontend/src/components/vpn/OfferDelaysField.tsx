import { SimpleGrid } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import { offerDelaysError, type OfferDelay } from '../../lib/vpnAccelPppForm'
import EntriesField from '../EntriesField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

interface OfferDelaysFieldProps {
  value: OfferDelay[]
  onChange: (value: OfferDelay[]) => void
  submitted: boolean
}

/** Several PPPoE servers share their clients with these delays: a client takes the
 * first offer. */
export default function OfferDelaysField({ value, onChange, submitted }: OfferDelaysFieldProps) {
  function delayError(delay: string) {
    if (!delay) return submitted && 'Enter a time or disable.'
    if (value.filter((other) => other.delay.trim() === delay).length > 1) return 'Already in the list. Enter another one.'
    if (delay !== 'disable' && numberError(delay, 1, 999999)) return 'Enter disable or a number from 1 to 999999.'
  }

  return (
    <EntriesField
      legend="Wait before answering"
      entryName="delay"
      entries={value}
      onChange={onChange}
      blank={() => ({ delay: '', sessions: '' })}
      error={submitted && offerDelaysError(value)}
    >
      {({ delay, sessions }, change, isNew) => (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="Wait (milliseconds)"
            required={isNew}
            locked={!isNew}
            placeholder="100"
            suggestions={['disable']}
            value={delay}
            onChange={(delay) => change({ delay })}
            error={isNew && delayError(delay.trim())}
            hint="Clients take the server that answers first, so another one gets them while it is up. disable accepts no more clients."
          />
          <TextField
            label="From this many sessions"
            inputMode="numeric"
            placeholder="from the start"
            value={sessions}
            onChange={(sessions) => change({ sessions })}
            error={numberError(sessions, 1, 999999)}
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}
