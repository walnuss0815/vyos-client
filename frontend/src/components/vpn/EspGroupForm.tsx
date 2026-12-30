import { SimpleGrid, Stack } from '@mantine/core'
import { useDhGroups } from '../../hooks/useDhGroups'
import { numberError } from '../../lib/fieldChecks'
import type { Queued } from '../../lib/queuedRows'
import { espGroupToOps, newEspGroup, type EspGroup } from '../../lib/vpnCryptoForm'
import { fieldOf } from '../../lib/formFields'
import CheckField from '../CheckField'
import SelectField from '../SelectField'
import TextField from '../TextField'
import ProposalsField from './ProposalsField'
import EntryDrawer from '../EntryDrawer'

const MAX_LIFE = 26843545600000

interface EspGroupFormProps {
  /** undefined = adding a new group. */
  group?: EspGroup
  groups: Queued<EspGroup>[]
  onClose: () => void
}

export default function EspGroupForm({ group, groups, onClose }: EspGroupFormProps) {
  const pfsOptions = ['enable', 'disable', ...useDhGroups().map((group) => `dh-group${group}`)]

  return (
    <EntryDrawer
      noun="ESP group"
      area="IPsec"
      namePlaceholder="ESP-DEFAULT"
      entry={group}
      blank={newEspGroup()}
      rows={groups}
      toOps={espGroupToOps}
      onClose={onClose}
    >
      {(form) => {
        const { values } = form
        const field = fieldOf(form)
        return (
          <>
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Mode"
                options={['tunnel', 'transport']}
                empty="Default (tunnel)"
                {...field('mode')}
                hint="tunnel connects networks, transport only the two routers themselves."
              />
              <SelectField
                label="PFS"
                options={pfsOptions}
                empty="Default (enable)"
                {...field('pfs')}
                hint="A new key exchange for each key, so that a stolen key doesn't open older traffic. enable takes the DH group of the IKE group."
              />
              <TextField
                label="Lifetime (seconds)"
                inputMode="numeric"
                placeholder="3600"
                {...field('lifetime')}
                error={numberError(values.lifetime, 30, 86400)}
              />
              <TextField
                label="Lifetime (bytes)"
                inputMode="numeric"
                placeholder="no limit"
                {...field('lifeBytes')}
                error={numberError(values.lifeBytes, 1024, MAX_LIFE)}
              />
              <TextField
                label="Lifetime (packets)"
                inputMode="numeric"
                placeholder="no limit"
                {...field('lifePackets')}
                error={numberError(values.lifePackets, 1000, MAX_LIFE)}
              />
            </SimpleGrid>
            <Stack gap="xs">
              <CheckField label="Compression" {...field('compression')} />
              <CheckField
                label="Leave new keys to the other side"
                {...field('noRekey')}
                hint="This router doesn't start the key change. If the other side doesn't either, the tunnel ends after its lifetime."
              />
            </Stack>
            <ProposalsField kind="esp-group" {...field('proposals')} hasField={form.hasField} />
          </>
        )
      }}
    </EntryDrawer>
  )
}
