import { Stack } from '@mantine/core'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { descriptionError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import type { PolicyRouteSettings } from '../../lib/policyRoutes'
import CheckField from '../CheckField'
import ListField from '../ListField'
import TextField from '../TextField'

/** The settings of a policy route besides its rules. */
export default function PolicyRouteFields(form: FormState<PolicyRouteSettings>) {
  const field = fieldOf(form)

  return (
    <Stack gap="xs">
      <ListField
        label="Interfaces"
        placeholder="eth1"
        suggestions={useInterfaceNames()}
        {...field('interfaces')}
        hint="Where the traffic comes in, such as the interface of your LAN. eth1.* stands for all VLANs of eth1. Without any, the policy does nothing."
      />
      <TextField label="Description" {...field('description')} error={descriptionError(form.values.description)} />
      <CheckField
        label="Log traffic that no rule matches"
        {...field('defaultLog')}
        hint="Writes a line to the firewall log for each packet, which can be a lot."
      />
    </Stack>
  )
}
