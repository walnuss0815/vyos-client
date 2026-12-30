import { Stack } from '@mantine/core'
import { useState } from 'react'
import { useOps } from '../../hooks/useOps'
import { newNameError } from '../../lib/fieldChecks'
import {
  blankVrrpSyncGroup,
  vrrpSyncGroupToOps,
  type VrrpGroup,
  type VrrpSyncGroup,
  type VrrpSyncGroupValues,
} from '../../lib/haVrrpForm'
import type { Queued } from '../../lib/queuedRows'
import { queueChanges } from '../../store/pendingChanges'
import FormDrawer from '../FormDrawer'
import ListField from '../ListField'
import TextField from '../TextField'
import VrrpScriptFields from './VrrpScriptFields'

interface VrrpSyncGroupFormProps {
  /** undefined = adding a new sync group. */
  syncGroup?: VrrpSyncGroup
  syncGroups: Queued<VrrpSyncGroup>[]
  groups: Queued<VrrpGroup>[]
  onClose: () => void
}

/** The drawer to add or edit a VRRP sync group. */
export default function VrrpSyncGroupForm({ syncGroup, syncGroups, groups, onClose }: VrrpSyncGroupFormProps) {
  const [nameInput, setNameInput] = useState(syncGroup?.name ?? '')
  const [initial] = useState<VrrpSyncGroupValues>(syncGroup ?? blankVrrpSyncGroup())
  const [values, setValues] = useState(initial)

  const name = nameInput.trim()
  const { ops, hasField } = useOps(
    () => vrrpSyncGroupToOps(name, syncGroup, values),
    (clean) => setValues((v) => clean(v, syncGroup)),
  )
  const members = groups.filter((group) => group.queued !== 'deleted')

  function update(changed: Partial<VrrpSyncGroupValues>) {
    setValues((v) => ({ ...v, ...changed }))
  }

  function memberError(member: string) {
    const group = members.find((group) => group.name === member)
    if (!group) return 'There is no such VRRP group.'
    if (group.healthPing || group.healthScript) return "Remove this group's own health check first."
  }

  return (
    <FormDrawer
      title={syncGroup ? `Edit sync group ${name}` : 'Add sync group'}
      dirty={syncGroup ? ops.length > 0 : name !== '' || values !== initial}
      onSubmit={() => queueChanges(ops, { kind: syncGroup ? 'changed' : 'new', text: `VRRP sync group ${name}` })}
      onClose={onClose}
    >
      {(submitted) => (
        <Stack gap="sm">
          <TextField
            label="Name"
            required={!syncGroup}
            data-autofocus={syncGroup ? undefined : true}
            disabled={!!syncGroup}
            value={nameInput}
            onChange={setNameInput}
            error={!syncGroup && (submitted || name) && newNameError(name, syncGroups)}
          />
          <ListField
            label="Members"
            data-autofocus={syncGroup ? true : undefined}
            suggestions={members.map((group) => group.name)}
            value={values.members}
            onChange={(members) => update({ members })}
            check={memberError}
            hint="The VRRP groups that change their state together. Only the health check of the sync group counts for them."
          />
          <VrrpScriptFields values={values} onChange={update} hasField={hasField} />
        </Stack>
      )}
    </FormDrawer>
  )
}
