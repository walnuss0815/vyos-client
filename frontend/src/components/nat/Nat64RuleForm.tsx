import { Anchor, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useIsSince } from '../../hooks/useIsSince'
import { descriptionError, ipv4Error, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  blankNat64Pool,
  blankNat64Rule,
  FREE_PORTS,
  nat64PrefixError,
  nat64RuleToOps,
  nat64Warnings,
  poolPortError,
  WELL_KNOWN_PREFIX,
  type Nat64Pool,
  type Nat64Rule,
  type Nat64Values,
} from '../../lib/nat64Form'
import type { Queued } from '../../lib/queuedRows'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import CheckGroupField from '../CheckGroupField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import FormDrawer from '../FormDrawer'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const PROTOCOLS = ['tcp', 'udp', 'icmp'] as const

interface Nat64RuleFormProps {
  /** undefined = creating a new rule. */
  rule?: Nat64Rule
  /** All rules of the list. */
  rules: Queued<Nat64Rule>[]
  onClose: () => void
}

/** The drawer to add or edit a NAT64 rule. */
export default function Nat64RuleForm({ rule, rules, onClose }: Nat64RuleFormProps) {
  const [ruleNumber, setRuleNumber] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState<Nat64Values>(rule ?? blankNat64Rule)
  const ownAddresses = (useInterfaces().data ?? []).flatMap(({ addresses }) => addresses.map(({ address }) => address))

  const number = ruleNumber.trim()
  const ops = nat64RuleToOps(number, rule, values)
  const warnings = nat64Warnings(values, ownAddresses, !useIsSince(2026, 11))
  const field = fieldOf<Nat64Values>({ values, update: (key, value) => setValues((v) => ({ ...v, [key]: value })) })

  function queue() {
    const description = values.description.trim()
    queueChanges(ops, {
      kind: rule ? 'changed' : 'new',
      text: `NAT64 rule ${number}${description && `: ${description}`}`,
    })
  }

  return (
    <FormDrawer
      title={rule ? `Edit NAT64 rule ${number}` : 'Add NAT64 rule'}
      dirty={ops.length > 0 && JSON.stringify(values) !== JSON.stringify(rule ?? blankNat64Rule())}
      warning={warnings.length > 0 && warnings.map((warning) => <div key={warning}>{warning}</div>)}
      numbered
      onSubmit={queue}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <Fieldset legend="General">
            <Stack gap="xs">
              <TextField
                label="Description"
                data-autofocus
                {...field('description')}
                error={descriptionError(values.description)}
              />
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <TextField
                  label="Rule number"
                  inputMode="numeric"
                  locked={!!rule}
                  value={ruleNumber}
                  onChange={setRuleNumber}
                  error={!rule && ruleNumberError(ruleNumber, rules)}
                />
                <SuggestField
                  label="Prefix"
                  required
                  suggestions={[WELL_KNOWN_PREFIX]}
                  {...field('prefix')}
                  error={(submitted || values.prefix.trim()) && nat64PrefixError(values.prefix)}
                  hint={`IPv6 addresses that stand for IPv4 addresses: the last 32 bits are the IPv4 address. ${WELL_KNOWN_PREFIX} is reserved for this. With a prefix of your own, others on the internet can use the translation too.`}
                />
              </SimpleGrid>
              <CheckField label="Disable this rule" {...field('disabled')} />
            </Stack>
          </Fieldset>

          <Text size="xs" c="dimmed">
            A pool has the IPv4 addresses and ports that the devices share as their sender. Without one, the router uses
            its own address with the ports {FREE_PORTS}, also if the address changes: that is right for most.
          </Text>
          <EntriesField
            legend="IPv4 pools"
            entryName="pool"
            entries={values.pools}
            onChange={field('pools').onChange}
            blank={() => blankNat64Pool(nextPoolNumber(values.pools))}
          >
            {(pool, change, isNew) => (
              <PoolFields
                pool={pool}
                change={change}
                isNew={isNew}
                numbers={values.pools.map((other) => other.number)}
                submitted={submitted}
              />
            )}
          </EntriesField>

          <OptionalFieldset legend="Only marked traffic" empty={values.mark === ''}>
            <TextField
              label="Mark"
              inputMode="numeric"
              placeholder="any"
              {...field('mark')}
              error={numberError(values.mark, 1, 2147483647)}
              hint="Translates only traffic that has this mark. Needs a pool."
            />
            <Text size="xs" c="dimmed" mt={4}>
              A rule under{' '}
              <Anchor component={Link} to="/policy/routes" inherit>
                Policy Routes
              </Anchor>{' '}
              can set it, for example for a single network.
            </Text>
          </OptionalFieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}

const nextPoolNumber = (pools: Nat64Pool[]) => String(Math.max(0, ...pools.map(({ number }) => Number(number) || 0)) + 1)

interface PoolFieldsProps {
  pool: Nat64Pool
  change: (values: Partial<Nat64Pool>) => void
  isNew: boolean
  numbers: string[]
  submitted: boolean
}

function PoolFields({ pool, change, isNew, numbers, submitted }: PoolFieldsProps) {
  const field = fieldOf<Nat64Pool>({ values: pool, update: (key, value) => change({ [key]: value }) })

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <EntryNameField
          label="Number"
          names={numbers}
          {...field('number')}
          isNew={isNew}
          submitted={submitted}
          placeholder="1"
          check={(number) => (/^[1-9]\d*$/.test(number) ? numberError(number, 1, 999999) : 'Enter a number from 1 to 999999.')}
        />
        <TextField
          label="Address"
          required
          placeholder="192.0.2.10"
          {...field('address')}
          error={(submitted && !pool.address.trim() && 'Enter an address.') || ipv4Error(pool.address)}
          hint="An IPv4 address or a prefix. Source NAT doesn't change this traffic anymore, so the answers have to find their way back to this address."
        />
        <TextField
          label="Ports"
          required
          placeholder={FREE_PORTS}
          {...field('port')}
          error={(submitted || pool.port.trim()) && poolPortError(pool.port)}
          hint={`${FREE_PORTS} for an address of the router. An address that nothing else uses can also have 1-32767.`}
        />
      </SimpleGrid>
      <TextField label="Description" {...field('description')} error={descriptionError(pool.description)} />
      <CheckGroupField
        label="Only for"
        options={PROTOCOLS}
        value={PROTOCOLS.filter((protocol) => pool[protocol])}
        onChange={(chosen) =>
          change({ tcp: chosen.includes('tcp'), udp: chosen.includes('udp'), icmp: chosen.includes('icmp') })
        }
        hint="None means all of them. Traffic without a pool for its protocol is not translated: ping needs icmp."
      />
      <CheckField label="Disable this pool" {...field('disabled')} />
    </Stack>
  )
}
