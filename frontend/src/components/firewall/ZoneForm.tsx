import { Fieldset, Stack } from '@mantine/core'
import { useState } from 'react'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { descriptionError, newNameError } from '../../lib/fieldChecks'
import type { FirewallZone, ZoneSettings } from '../../lib/firewallTypes'
import { firewallNameError } from '../../lib/firewallParse'
import { blankZone, zoneToOps } from '../../lib/firewallZoneForm'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import LocalZoneWarning from './LocalZoneWarning'
import RulesetNameFields from './RulesetNameFields'

interface ZoneFormProps {
  /** undefined = creating a new zone. */
  zone?: FirewallZone
  zones: Queued<FirewallZone>[]
  onClose: () => void
}

/** The drawer to add or edit a zone. */
export default function ZoneForm({ zone, zones, onClose }: ZoneFormProps) {
  const [nameInput, setNameInput] = useState(zone?.name ?? '')
  const [values, setValues] = useState<ZoneSettings>(zone ?? blankZone)
  const interfaceNames = useInterfaceNames()

  const name = nameInput.trim()
  const others = zones.filter((other) => other.name !== name && other.queued !== 'deleted')
  const oldMemberPath = (zone ? [zone] : zones).some((other) => other.oldMemberPath)
  const hasLocalZone = others.some((other) => other.localZone)
  // VyOS doesn't accept members in the local zone.
  const settings = values.localZone ? { ...values, interfaces: [] } : values
  const ops = zoneToOps(name, zone, settings, oldMemberPath)

  const update = <K extends keyof ZoneSettings>(key: K, value: ZoneSettings[K]) =>
    setValues((v) => ({ ...v, [key]: value }))

  function nameError() {
    return newNameError(name, zones) ?? firewallNameError(name)
  }

  function interfaceError(value: string) {
    const user = others.find((other) => other.interfaces.includes(value))
    return user && `It is already in zone ${user.name}.`
  }

  function sourceError(source: string) {
    if (!source.trim()) return 'Enter a zone.'
    if (values.from.filter((entry) => entry.zone.trim() === source.trim()).length > 1) return 'This zone has two entries.'
  }

  return (
    <FormDrawer
      title={zone ? `Edit zone ${name}` : 'Add zone'}
      dirty={zone ? ops.length > 0 : name !== '' || values !== blankZone}
      onSubmit={() => queueChanges(ops, { kind: zone ? 'changed' : 'new', text: `zone ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          {(values.localZone || (zone && hasLocalZone)) && <LocalZoneWarning />}
          <Fieldset legend="General">
            <Stack gap="xs">
              <TextField
                label="Name"
                required={!zone}
                disabled={!!zone}
                data-autofocus={zone ? undefined : true}
                placeholder="LAN"
                value={nameInput}
                onChange={setNameInput}
                error={!zone && (submitted || name) && nameError()}
              />
              <TextField
                label="Description"
                data-autofocus={zone ? true : undefined}
                value={values.description}
                onChange={(value) => update('description', value)}
                error={descriptionError(values.description)}
              />
              {!zone && !hasLocalZone && (
                <CheckField
                  label="Local zone"
                  value={values.localZone}
                  onChange={(value) => update('localZone', value)}
                  hint="The router itself: traffic that is for it or comes from it, not what only passes through. There can be one local zone."
                />
              )}
              {!values.localZone && (
                <ListField
                  label="Interfaces"
                  required={!zone?.vrfs.length}
                  placeholder="eth1, eth2"
                  suggestions={interfaceNames}
                  value={values.interfaces}
                  onChange={(value) => update('interfaces', value)}
                  check={interfaceError}
                  error={submitted && values.interfaces.length === 0 && !zone?.vrfs.length && 'Enter an interface.'}
                />
              )}
            </Stack>
          </Fieldset>

          <EntriesField
            legend="Rulesets for traffic from other zones"
            entryName="source zone"
            entries={values.from}
            onChange={(from) => update('from', from)}
            blank={() => ({ zone: '', name: '', ipv6Name: '' })}
          >
            {(source, updateSource, isNew) => (
              <Stack gap="xs">
                <SuggestField
                  label="From zone"
                  disabled={!isNew}
                  suggestions={others.map((other) => other.name)}
                  value={source.zone}
                  onChange={(value) => updateSource({ zone: value })}
                  error={isNew && (submitted || source.zone) && sourceError(source.zone)}
                />
                <RulesetNameFields
                  values={source}
                  onChange={updateSource}
                  error={submitted && !source.name.trim() && !source.ipv6Name.trim() && 'Enter at least one ruleset.'}
                />
              </Stack>
            )}
          </EntriesField>

          <Fieldset legend="Everything else that enters this zone">
            <Stack gap="xs">
              <SelectField
                label="Default action"
                options={['drop', 'reject']}
                empty="Default (drop)"
                value={values.defaultAction}
                onChange={(value) => update('defaultAction', value)}
                hint="For traffic from zones without a ruleset above. drop discards it silently, reject also tells the sender."
              />
              <CheckField
                label="Log this traffic"
                value={values.defaultLog}
                onChange={(value) => update('defaultLog', value)}
              />
            </Stack>
          </Fieldset>
        </Stack>
      )}
    </FormDrawer>
  )
}
