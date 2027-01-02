import { SimpleGrid } from '@mantine/core'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  BLANK_WAN_INTERFACE,
  newWanCheck,
  wanInterfaceToOps,
  type WanCheck,
  type WanInterface,
} from '../../lib/loadBalancingWanForm'
import type { Queued } from '../../lib/queuedRows'
import EntriesField from '../EntriesField'
import EntryDrawer from '../EntryDrawer'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

interface WanInterfaceFormProps {
  /** undefined = adding a new interface. */
  entry?: WanInterface
  interfaces: Queued<WanInterface>[]
  onClose: () => void
}

/** The drawer to add or edit an interface of WAN load balancing. */
export default function WanInterfaceForm({ entry, interfaces, onClose }: WanInterfaceFormProps) {
  return (
    <EntryDrawer
      noun="WAN interface"
      entry={entry}
      blank={BLANK_WAN_INTERFACE}
      rows={interfaces}
      toOps={wanInterfaceToOps}
      nameLabel="Interface"
      namePlaceholder="eth0"
      nameSuggestions={useInterfaceNames()}
      onClose={onClose}
    >
      {(form) => {
        const { values, update, submitted } = form
        const field = fieldOf(form)
        const nexthop = values.nexthop.trim()
        return (
          <>
            <SuggestField
              label="Next hop"
              required
              placeholder="192.0.2.1"
              suggestions={['dhcp']}
              {...field('nexthop')}
              error={
                (submitted && !nexthop && 'Enter an address or dhcp.') ||
                (nexthop !== 'dhcp' && ipAddressError(nexthop, 'IPv4'))
              }
              hint="The provider's router. With dhcp, it is the one that the interface gets by DHCP or PPPoE."
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Failures"
                inputMode="numeric"
                placeholder="1"
                {...field('failureCount')}
                error={numberError(values.failureCount, 1, 10)}
                hint="How often in a row the checks have to fail before the interface is no longer used."
              />
              <TextField
                label="Successes"
                inputMode="numeric"
                placeholder="1"
                {...field('successCount')}
                error={numberError(values.successCount, 1, 10)}
                hint="How often in a row the checks have to succeed before the interface is used again."
              />
            </SimpleGrid>
            <EntriesField
              legend="Health checks (default: ping the next hop)"
              entryName="check"
              entries={values.checks}
              onChange={(checks) => update('checks', checks)}
              blank={() => newWanCheck(values.checks)}
            >
              {(check, change, isNew) => (
                <CheckFields
                  check={check}
                  change={change}
                  submitted={submitted}
                  isNew={isNew}
                  isTwice={values.checks.filter((other) => other.number.trim() === check.number.trim()).length > 1}
                />
              )}
            </EntriesField>
          </>
        )
      }}
    </EntryDrawer>
  )
}

interface CheckFieldsProps {
  check: WanCheck
  change: (values: Partial<WanCheck>) => void
  submitted: boolean
  isNew: boolean
  isTwice: boolean
}

function CheckFields({ check, change, submitted, isNew, isTwice }: CheckFieldsProps) {
  const field = (key: keyof WanCheck) => ({
    value: check[key],
    onChange: (value: string) => change({ [key]: value }),
  })
  const usesScript = check.type === 'user-defined'

  return (
    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
      <TextField
        label="Number"
        inputMode="numeric"
        required={isNew}
        locked={!isNew}
        {...field('number')}
        error={
          isNew &&
          ((!check.number.trim() && 'Enter a number.') ||
            (isTwice && 'Already in the list. Enter another one.') ||
            numberError(check.number, 0, 4294967295))
        }
        hint="All checks have to succeed."
      />
      <SelectField
        label="Type"
        options={['ping', 'ttl', 'user-defined']}
        empty="Default (ping)"
        {...field('type')}
        hint="ttl checks whether the way to the target works up to a number of hops, and user-defined runs a script."
      />
      {(!usesScript || check.target) && (
        <TextField
          label="Target"
          required={!usesScript}
          placeholder="192.0.2.1"
          {...field('target')}
          error={
            (submitted && !usesScript && !check.target.trim() && 'Enter an address.') ||
            ipAddressError(check.target, 'IPv4')
          }
        />
      )}
      {(usesScript || check.script) && (
        <TextField
          label="Script"
          required={usesScript}
          placeholder="/config/scripts/check.sh"
          {...field('script')}
          error={submitted && usesScript && !check.script.trim() && 'Enter the path of a script.'}
          hint="Has to exist on the router and be executable. It succeeds with the exit code 0."
        />
      )}
      {(!usesScript || check.responseTime) && (
        <TextField
          label="Response time (seconds)"
          inputMode="numeric"
          placeholder="5"
          {...field('responseTime')}
          error={numberError(check.responseTime, 1, 30)}
          hint="How long to wait for an answer."
        />
      )}
      {(check.type === 'ttl' || check.ttlLimit) && (
        <TextField
          label="Hops"
          inputMode="numeric"
          placeholder="1"
          {...field('ttlLimit')}
          error={numberError(check.ttlLimit, 1, 254)}
        />
      )}
    </SimpleGrid>
  )
}
