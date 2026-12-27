import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { useState } from 'react'
import { usePolicyNames } from '../../hooks/usePolicyNames'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import {
  asPathError,
  blankRouteMapRule,
  communityError,
  metricError,
  ROUTE_MAP_PROTOCOLS,
  routeMapRuleToOps,
  WELL_KNOWN_COMMUNITIES,
  type RouteMapRule,
  type RouteMapRuleValues,
} from '../../lib/routeMapForm'
import { nextRuleNumber, ruleNumberError } from '../../lib/ruleNumbers'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import type { PolicyRuleFormProps } from './PolicySection'

const MAX_32_BIT = 4294967295

/** The drawer for a rule of a route map. */
export default function RouteMapRuleForm({ kind, list, rule, rules, onClose }: PolicyRuleFormProps<RouteMapRule>) {
  const [numberInput, setNumberInput] = useState(rule?.number ?? nextRuleNumber(rules))
  const [values, setValues] = useState<RouteMapRuleValues>(rule ?? blankRouteMapRule())
  const names = usePolicyNames()

  const number = numberInput.trim()
  const target = `${kind} ${list} rule ${number}`
  const ops = routeMapRuleToOps({ list, number }, rule, values)
  const { action, call, goto, next, addCommunities, replaceCommunities, removeCommunities, removeCommunityList } = values

  function field<K extends keyof RouteMapRuleValues>(key: K) {
    return {
      value: values[key],
      onChange: (value: RouteMapRuleValues[K]) => setValues((v) => ({ ...v, [key]: value })),
    }
  }

  function actionError(submitted: boolean) {
    if (submitted && !action) return 'Choose an action.'
    if (action === 'deny' && (goto.trim() || next)) return "Can't continue with another rule after deny."
  }

  function gotoError() {
    if (goto.trim() && Number(goto) <= Number(number)) return 'Enter the number of a later rule.'
    return numberError(goto, 1, 65535)
  }

  const removesAll = removeCommunities && "Can't be combined with removing all communities."

  return (
    <FormDrawer
      title={rule ? `Edit ${target}` : `Add rule to ${kind} ${list}`}
      dirty={ops.length > 0}
      onSubmit={() => queueChanges(ops, { kind: rule ? 'changed' : 'new', text: target })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <SimpleGrid cols={2} spacing="xs">
            <TextField
              label="Rule number"
              inputMode="numeric"
              disabled={!!rule}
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
              <SimpleGrid cols={2} spacing="xs">
                <SuggestField
                  label="IPv4 prefix list"
                  placeholder="any"
                  suggestions={names('prefix-list')}
                  {...field('matchPrefixList')}
                  hint="A route has to match everything that is set here. Without any condition, the rule matches all routes."
                />
                <SuggestField
                  label="IPv6 prefix list"
                  placeholder="any"
                  suggestions={names('prefix-list6')}
                  {...field('matchPrefixList6')}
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
                />
                <SuggestField
                  label="Community list"
                  placeholder="any"
                  suggestions={names('community-list')}
                  {...field('matchCommunity')}
                />
                <TextField
                  label="Metric"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('matchMetric')}
                  error={numberError(values.matchMetric, 1, 65535)}
                />
                <TextField
                  label="Local preference"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('matchLocalPreference')}
                  error={numberError(values.matchLocalPreference, 0, MAX_32_BIT)}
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

          <Fieldset legend="Change the route">
            <SimpleGrid cols={2} spacing="xs">
              <TextField
                label="Set metric"
                placeholder="unchanged"
                {...field('setMetric')}
                error={metricError(values.setMetric)}
                hint="A new value, a change like +10 or -10, or rtt for the round trip time to the next hop."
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
                error={asPathError(values.setAsPathPrepend)}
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

          <OptionalFieldset
            legend="Change communities"
            empty={!addCommunities.length && !replaceCommunities.length && !removeCommunities && !removeCommunityList}
          >
            <Stack gap="xs">
              <ListField
                label="Add communities"
                placeholder="none"
                suggestions={WELL_KNOWN_COMMUNITIES}
                {...field('addCommunities')}
                check={communityError}
                error={addCommunities.length > 0 && removesAll}
              />
              <ListField
                label="Replace all communities with"
                placeholder="unchanged"
                suggestions={WELL_KNOWN_COMMUNITIES}
                {...field('replaceCommunities')}
                check={communityError}
                error={
                  replaceCommunities.length > 0 &&
                  (addCommunities.length > 0 ? "Can't be combined with adding communities." : removesAll)
                }
              />
              <SuggestField
                label="Remove those in community list"
                placeholder="none"
                suggestions={names('community-list')}
                {...field('removeCommunityList')}
                error={
                  removeCommunityList.trim() &&
                  (replaceCommunities.length > 0 ? "Can't be combined with replacing all communities." : removesAll)
                }
              />
              <CheckField label="Remove all communities" {...field('removeCommunities')} />
            </Stack>
          </OptionalFieldset>

          <OptionalFieldset legend="After a match" empty={!call && !goto && !next}>
            <Stack gap="xs">
              <SimpleGrid cols={2} spacing="xs">
                <SuggestField
                  label="Also check route map"
                  placeholder="none"
                  suggestions={names('route-map').filter((name) => name !== list)}
                  {...field('call')}
                  error={call.trim() === list && "A route map can't check itself."}
                  hint="If the other route map denies the route, this rule denies it too."
                />
                <TextField
                  label="Continue with rule"
                  inputMode="numeric"
                  placeholder="none"
                  {...field('goto')}
                  error={gotoError()}
                  hint="Skips the rules in between. Normally the first match ends the route map."
                />
              </SimpleGrid>
              <CheckField label="Continue with the next rule" {...field('next')} />
            </Stack>
          </OptionalFieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}
