import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import { numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { ikeGroupToOps, newIkeGroup, type IkeGroup } from '../../lib/vpnCryptoForm'
import { fieldOf } from '../../lib/formFields'
import CheckField from '../CheckField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import ProposalsField from './ProposalsField'
import EntryDrawer from '../EntryDrawer'

interface IkeGroupFormProps {
  /** undefined = adding a new group. */
  group?: IkeGroup
  groups: Queued<IkeGroup>[]
  onClose: () => void
}

export default function IkeGroupForm({ group, groups, onClose }: IkeGroupFormProps) {
  return (
    <EntryDrawer
      noun="IKE group"
      area="IPsec"
      namePlaceholder="IKE-DEFAULT"
      entry={group}
      blank={newIkeGroup()}
      rows={groups}
      toOps={ikeGroupToOps}
      onClose={onClose}
    >
      {(form) => {
        const { values } = form
        const field = fieldOf(form)
        return (
          <>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="IKE version"
                options={['ikev2', 'ikev1']}
                empty="Both"
                {...field('keyExchange')}
                hint="Use ikev2 unless the other side is too old for it."
              />
              <TextField
                label="Lifetime (seconds)"
                inputMode="numeric"
                placeholder="28800"
                {...field('lifetime')}
                error={numberError(values.lifetime, 0, 86400)}
              />
              <SelectField
                label="IKEv1 mode"
                options={['main', 'aggressive']}
                empty="Default (main)"
                {...field('mode')}
                hint="The aggressive mode is faster, but shows who the two sides are."
              />
              <SelectField
                label="When a tunnel closes"
                options={['none', 'trap', 'start']}
                empty="Default (none)"
                {...field('closeAction')}
                hint="If the other side closes it unexpectedly: start connects again at once, trap when there is traffic for it."
              />
            </SimpleGrid>

            <ProposalsField kind="ike-group" {...field('proposals')} hasField={form.hasField} />

            <Fieldset legend="Dead peer detection">
              <Stack gap="xs">
                <CheckField
                  label="Check whether the other side still answers"
                  {...field('dpd')}
                />
                {values.dpd && (
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <SelectField
                      label="If it doesn't answer"
                      options={['trap', 'clear', 'restart']}
                      empty="Default (clear)"
                      {...field('dpdAction')}
                      hint="clear closes the tunnel, restart connects again at once, trap when there is traffic for it."
                    />
                    <TextField
                      label="Interval (seconds)"
                      inputMode="numeric"
                      placeholder="30"
                      {...field('dpdInterval')}
                      error={numberError(values.dpdInterval, 2, 86400)}
                    />
                    <TextField
                      label="Timeout (seconds)"
                      inputMode="numeric"
                      placeholder="120"
                      {...field('dpdTimeout')}
                      error={numberError(values.dpdTimeout, 2, 86400)}
                      hint="Only for IKEv1."
                    />
                  </SimpleGrid>
                )}
              </Stack>
            </Fieldset>

            <Fieldset legend="IKEv2">
              <Stack gap="xs">
                <CheckField
                  label="Check the identity again with each new key"
                  {...field('reauth')}
                  hint="Interrupts the tunnel for a moment each time. Peers need the setting to inherit it."
                />
                <CheckField
                  label="No MOBIKE"
                  {...field('noMobike')}
                  hint="MOBIKE keeps a tunnel when the address of one side changes."
                />
              </Stack>
            </Fieldset>
          </>
        )
      }}
    </EntryDrawer>
  )
}
