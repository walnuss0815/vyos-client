import { SimpleGrid, Stack } from '@mantine/core'
import { useInterfaceNamesIn } from '../../hooks/useInterfaceNamesIn'
import { fieldOf } from '../../lib/formFields'
import { domainNameError } from '../../lib/openfabricForm'
import type { ConfigOp } from '../../lib/vyosApi'
import SettingsForm from '../SettingsForm'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import NetField from './NetField'

export interface IsisStart {
  net: string
  domain: string
  interface: string
}

interface IsisStartFormProps {
  /** Such as "IS-IS in VRF red". */
  target: string
  base?: string[]
  vrf?: string
  /** Whether it needs the name of a domain, like OpenFabric. */
  hasDomain?: boolean
  toOps: (values: IsisStart) => ConfigOp[]
  onClose: () => void
}

const EMPTY: IsisStart = { net: '', domain: '', interface: '' }

/** What VyOS needs to switch IS-IS or OpenFabric on. */
export default function IsisStartForm({ target, base, vrf = '', hasDomain, toOps, onClose }: IsisStartFormProps) {
  const { names, outsideError } = useInterfaceNamesIn(vrf)
  return (
    <SettingsForm<IsisStart>
      target={target}
      saved={EMPTY}
      committed={EMPTY}
      toOps={(before, after) => (before === after ? [] : toOps(after))}
      onClose={onClose}
    >
      {(form) => {
        const { values, submitted } = form
        const field = fieldOf(form)
        return (
          <Stack gap="sm">
            <NetField {...field('net')} submitted={submitted} base={base} vrf={vrf} />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              {hasDomain && (
                <TextField
                  label="Domain"
                  required
                  placeholder="fabric"
                  {...field('domain')}
                  error={domainNameError(values.domain) ?? (submitted && !values.domain.trim() && 'Enter a name.')}
                  hint="A name for it on this router. The other routers don't need the same."
                />
              )}
              <SuggestField
                label="First interface"
                required
                placeholder="eth1"
                suggestions={names}
                {...field('interface')}
                error={outsideError(values.interface) ?? (submitted && !values.interface.trim() && 'Enter an interface.')}
                hint="One that leads to another router. More can follow later."
              />
            </SimpleGrid>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
