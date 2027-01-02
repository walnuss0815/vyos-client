import { SimpleGrid, Stack, Text } from '@mantine/core'
import { useState } from 'react'
import { useOps } from '../../hooks/useOps'
import { usePolicyNames } from '../../hooks/usePolicyNames'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { fieldOf, missingError } from '../../lib/formFields'
import {
  asPathError,
  blankRouteMapRule,
  isBlank,
  metricError,
  ROUTE_MAP_PROTOCOLS,
  routeMapRuleToOps,
  routeMapRuleWarnings,
  type RouteMapRule,
  type RouteMapRuleValues,
} from '../../lib/routeMapForm'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import Fieldset from '../Fieldset'
import FormDrawer from '../FormDrawer'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import type { PolicyRuleFormProps } from './PolicySection'
import RouteMapChangeGroups from './RouteMapChangeGroups'
import RouteMapMatchGroups from './RouteMapMatchGroups'

const MAX_32_BIT = 4294967295

/** The drawer for a rule of a route map. */
export default function RouteMapRuleForm({ kind, list, rule, rules, onClose }: PolicyRuleFormProps<RouteMapRule>) {
  const [numberInput, setNumberInput] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState<RouteMapRuleValues>(rule ?? blankRouteMapRule())
  const names = usePolicyNames()

  const number = numberInput.trim()
  const target = `${kind} ${list} rule ${number}`
  const { ops, hasField } = useOps(
    () => routeMapRuleToOps({ list, number }, rule, values),
    (clean) => setValues((v) => clean(v, rule)),
  )
  const { action, call, goto, next, continueWith } = values
  // `continue` is an older way to write the same. Once it is emptied, the field
  // is for the usual one.
  const jump = continueWith && !goto ? 'continueWith' : 'goto'
  const warnings = routeMapRuleWarnings(values, names)

  const update = <K extends keyof RouteMapRuleValues>(key: K, value: RouteMapRuleValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }))
  const form = { values, update, submitted: false, hasField }
  const field = fieldOf(form)

  function actionError(submitted: boolean) {
    if (submitted && !action) return 'Choose an action.'
    if (action === 'deny' && (goto.trim() || next || continueWith.trim())) return "Can't continue with another rule after deny."
  }

  function jumpError(key: 'goto' | 'continueWith') {
    const value = values[key].trim()
    if (value && Number(value) <= Number(number)) return 'Enter the number of a later rule.'
    if (key === 'continueWith' && value && next) return "Can't be combined with the next rule."
    return numberError(value, 1, 65535)
  }

  return (
    <FormDrawer
      title={rule ? `Edit ${target}` : `Add rule to ${kind} ${list}`}
      dirty={ops.length > 0}
      warning={warnings.length > 0 && warnings.map((warning) => <div key={warning}>{warning}</div>)}
      numbered
      onSubmit={() => queueChanges(ops, { kind: rule ? 'changed' : 'new', text: target })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Rule number"
              inputMode="numeric"
              locked={!!rule}
              value={numberInput}
              onChange={setNumberInput}
              error={!rule && ruleNumberError(numberInput, rules, 65535)}
              hint={rule ? undefined : 'Rules are checked from the lowest to the highest number. The first match wins.'}
            />
            <SelectField
              label="Action"
              required
              data-autofocus
              options={['permit', 'deny']}
              empty="Choose an action"
              {...field('action')}
              error={actionError(submitted)}
              hint="Permit lets the route through with the changes below, deny drops it. A route that matches no rule is denied."
            />
          </SimpleGrid>
          <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />

          <Fieldset legend="Match routes with">
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SuggestField
                  label="IPv4 prefix list"
                  placeholder="any"
                  suggestions={names('prefix-list')}
                  {...field('matchPrefixList')}
                  error={missingError(values.matchPrefixList.trim(), names('prefix-list'), 'IPv4 prefix list')}
                  hint="A route has to match everything that is set here. Without any condition, the rule matches all routes."
                />
                <SuggestField
                  label="IPv6 prefix list"
                  placeholder="any"
                  suggestions={names('prefix-list6')}
                  {...field('matchPrefixList6')}
                  error={missingError(values.matchPrefixList6.trim(), names('prefix-list6'), 'IPv6 prefix list')}
                />
                <SuggestField
                  label="AS path list"
                  placeholder="any"
                  suggestions={names('as-path-list')}
                  {...field('matchAsPath')}
                />
                <SelectField
                  label="Learned from"
                  options={ROUTE_MAP_PROTOCOLS}
                  empty="any protocol"
                  {...field('matchProtocol')}
                  hint="OSPF ignores the condition, so that the rule matches every route there. Give each source under Redistribution a route map of its own instead."
                />
                <SuggestField
                  label="Community list"
                  placeholder="any"
                  suggestions={names('community-list')}
                  {...field('matchCommunity')}
                  error={missingError(values.matchCommunity.trim(), names('community-list'), 'community list')}
                />
                <TextField
                  label="Metric"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('matchMetric')}
                  error={numberError(values.matchMetric, 1, 65535)}
                  hint="OSPF ignores the condition, so that the rule matches every route there."
                />
                <TextField
                  label="Local preference"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('matchLocalPreference')}
                  error={numberError(values.matchLocalPreference, 0, MAX_32_BIT)}
                />
                <SelectField
                  label="Origin"
                  options={['igp', 'egp', 'incomplete']}
                  empty="any"
                  {...field('matchOrigin')}
                  hint="How the route came into BGP. incomplete stands for routes that were redistributed."
                />
                <TextField
                  label="Tag"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('matchTag')}
                  error={numberError(values.matchTag, 1, 65535)}
                  hint="A number that was put on the route when it was redistributed, often to avoid loops."
                />
              </SimpleGrid>
              <CheckField
                label="No other communities than those in the list"
                {...field('matchCommunityExactly')}
                hint="Otherwise a route may have more communities than the list asks for."
              />
            </Stack>
          </Fieldset>

          <RouteMapMatchGroups {...form} names={names} />

          <Fieldset legend="Change the route">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <TextField
                label="Set metric"
                placeholder="unchanged"
                {...field('setMetric')}
                error={metricError(values.setMetric)}
                hint="A new value, a change like +10 or -10, or rtt for the round trip time to the next hop."
              />
              <SelectField
                label="Set OSPF metric type"
                options={['type-1', 'type-2']}
                labels={{ 'type-1': 'type 1', 'type-2': 'type 2' }}
                empty="unchanged"
                {...field('setMetricType')}
                hint="Only for routes that OSPF takes over from other protocols. With type 1, the metric grows with the way to this router. With type 2, it is the same everywhere."
              />
              <TextField
                label="Set local preference"
                inputMode="numeric"
                placeholder="unchanged"
                {...field('setLocalPreference')}
                error={numberError(values.setLocalPreference, 0, MAX_32_BIT)}
                hint="Within your own AS, BGP prefers the route with the highest value."
              />
              <TextField
                label="Set weight"
                inputMode="numeric"
                placeholder="unchanged"
                {...field('setWeight')}
                error={numberError(values.setWeight, 0, MAX_32_BIT)}
                hint="BGP compares this first. It only counts on this router and isn't sent to others."
              />
              <SelectField
                label="Set origin"
                options={['igp', 'egp', 'incomplete']}
                empty="unchanged"
                {...field('setOrigin')}
                hint="How the route came into BGP. igp is preferred to egp, and egp to incomplete."
              />
              <TextField
                label="Set tag"
                inputMode="numeric"
                placeholder="unchanged"
                {...field('setTag')}
                error={numberError(values.setTag, 1, 65535)}
              />
              <TextField
                label="Prepend to AS path"
                placeholder="64512 64512"
                {...field('setAsPathPrepend')}
                error={
                  asPathError(values.setAsPathPrepend) ??
                  (!isBlank(values.setAsPathPrepend) &&
                    !isBlank(values.setAsPathPrependLast) &&
                    "Can't be combined with repeating the last AS.")
                }
                hint="A longer path makes the route less attractive to others. Usually your own AS number, several times."
              />
              <TextField
                label="Remove from AS path"
                placeholder="nothing"
                {...field('setAsPathExclude')}
                error={values.setAsPathExclude.trim() !== 'all' && asPathError(values.setAsPathExclude)}
                hint="AS numbers, or all to empty the path."
              />
            </SimpleGrid>
          </Fieldset>

          <RouteMapChangeGroups {...form} names={names} />

          <OptionalFieldset legend="After a match" empty={!call && !goto && !next && !continueWith}>
            <Stack gap="xs">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <SuggestField
                  label="Also check route map"
                  placeholder="none"
                  suggestions={names('route-map').filter((name) => name !== list)}
                  {...field('call')}
                  error={call.trim() === list && "A route map can't check itself."}
                  hint="If the other route map denies the route, this rule denies it too. The changes of both apply."
                />
                <TextField
                  label="Continue with rule"
                  inputMode="numeric"
                  placeholder="none"
                  {...field(jump)}
                  error={jumpError(jump)}
                  hint="Skips the rules in between. If the rule doesn't exist, the next higher one follows."
                />
              </SimpleGrid>
              <CheckField label="Continue with the next rule" {...field('next')} />
              {goto && continueWith && (
                <TextField
                  label="Continue with rule (older option)"
                  inputMode="numeric"
                  {...field('continueWith')}
                  error={jumpError('continueWith')}
                />
              )}
              <Text size="xs" c="dimmed">
                Normally, the first match ends the route map. If the route goes on, it also has to match one of the later
                rules: otherwise it is denied, unless there is no later rule.
              </Text>
            </Stack>
          </OptionalFieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}
