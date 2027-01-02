import { Alert, Anchor, Button, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useIsSince } from '../../hooks/useIsSince'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { evenWeights, weightSum } from '../../lib/natRuleForm'
import type { NATBackend } from '../../lib/natTypes'
import CheckGroupField from '../CheckGroupField'
import EntriesField from '../EntriesField'
import OptionalFieldset from '../OptionalFieldset'
import TextField from '../TextField'

interface LoadBalanceFieldsProps {
  side: 'source' | 'destination'
  backends: NATBackend[]
  hash: string[]
  onChange: (values: { backends?: NATBackend[]; hash?: string[] }) => void
  submitted: boolean
}

/** Spreads the connections of a NAT rule over several addresses. */
export default function LoadBalanceFields({ side, backends, hash, onChange, submitted }: LoadBalanceFieldsProps) {
  const isSource = side === 'source'
  const noun = isSource ? 'address' : 'server'
  const isValid = ({ weight }: NATBackend) => weight.trim() !== '' && !numberError(weight, 1, 100)
  const sum = backends.length > 0 && backends.every(isValid) ? weightSum(backends) : undefined
  const even = evenWeights(backends)
  const takesWeightsAsPercent = !useIsSince(2026, 11)

  function addressError(address: string, index: number) {
    if (!address.trim()) return submitted && 'Enter an address.'
    if (backends.findIndex((other) => other.address.trim() === address.trim()) < index) return 'Already in the list. Enter another one.'
    return ipAddressError(address, 'IPv4')
  }

  return (
    <OptionalFieldset legend="Load balancing" empty={backends.length === 0 && hash.length === 0}>
      <Stack gap="xs" align="stretch">
        <Text size="xs" c="dimmed">
          {isSource ? (
            'Spreads connections over several sender addresses, instead of the translation address.'
          ) : (
            <>
              Spreads connections over several servers, instead of the translation address. Unlike{' '}
              <Anchor component={Link} to="/load-balancing/haproxy" inherit>
                HAProxy
              </Anchor>
              , it works for all protocols and the servers see the address of the client, but a server that fails still
              gets its share.
            </>
          )}
        </Text>
        <EntriesField
          legend={isSource ? 'Addresses' : 'Servers'}
          entryName={noun}
          entries={backends}
          onChange={(entries) => onChange({ backends: entries })}
          blank={() => {
            const rest = 100 - weightSum(backends)
            return { address: '', weight: rest > 0 ? String(rest) : '' }
          }}
        >
          {(backend, update, isNew) => {
            const index = backends.indexOf(backend)
            return (
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Address"
                  required
                  locked={!isNew}
                  placeholder={isSource ? '203.0.113.10' : '192.168.1.10'}
                  value={backend.address}
                  onChange={(address) => update({ address })}
                  error={isNew && addressError(backend.address, index)}
                />
                <TextField
                  label="Weight"
                  required
                  inputMode="numeric"
                  value={backend.weight}
                  onChange={(weight) => update({ weight })}
                  error={numberError(backend.weight, 1, 100) ?? (submitted && !backend.weight.trim() && 'Enter a weight.')}
                  hint="Its share of the connections in percent. All weights together should be 100."
                />
              </SimpleGrid>
            )
          }}
        </EntriesField>
        {sum !== undefined && sum !== 100 && (
          <Alert color="yellow" py="xs">
            The weights add up to {sum} instead of 100.{' '}
            {!takesWeightsAsPercent
              ? 'VyOS adjusts the shares.'
              : sum < 100
                ? `This version of VyOS doesn't translate ${100 - sum} of 100 connections then.`
                : 'In this version of VyOS, the last ones in the list get less than their share then, or nothing.'}
          </Alert>
        )}
        {backends.length > 1 && backends.some(({ weight }, i) => weight.trim() !== even[i].weight) && (
          <Button variant="default" size="compact-xs" className="self-start" onClick={() => onChange({ backends: even })}>
            Same share for all
          </Button>
        )}
        {(backends.length > 0 || hash.length > 0) && (
          <CheckGroupField
            label={`Same ${noun} for the same`}
            options={['source-address', 'destination-address', 'source-port', 'destination-port']}
            value={hash}
            onChange={(value) => onChange({ hash: value })}
            hint={`Without a choice, each connection gets a random ${noun}. With source-address, a client always gets the same one, for example to stay signed in. ${
              hash.includes('random') ? 'VyOS ignores the others next to random. ' : ''
            }Ports need tcp or udp.`}
          />
        )}
      </Stack>
    </OptionalFieldset>
  )
}
