import { SimpleGrid, Stack } from '@mantine/core'
import { useInterfaceNamesIn } from '../../hooks/useInterfaceNamesIn'
import { ipAddressError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import { ldpStartToOps, type LdpStart } from '../../lib/mplsForm'
import ListField from '../ListField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'
import TransportAddressField from './TransportAddressField'

interface LdpStartFormProps {
  /** The interfaces on which MPLS is already on. */
  withMpls: string[]
  onClose: () => void
}

/** What VyOS needs to switch LDP on. */
export default function LdpStartForm({ withMpls, onClose }: LdpStartFormProps) {
  // LDP only runs outside of VRFs, unlike MPLS.
  const { names } = useInterfaceNamesIn('')
  const blank: LdpStart = {
    routerId: '',
    transportAddress: '',
    interfaces: withMpls.filter((name) => names.includes(name)),
  }

  return (
    <SettingsForm<LdpStart>
      target="LDP"
      saved={blank}
      committed={blank}
      toOps={(before, after) => (before === after ? [] : ldpStartToOps(after, withMpls))}
      onClose={onClose}
    >
      {({ values, update, submitted }) => {
        const field = fieldOf({ values, update })
        return (
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <LdpRouterIdField {...field('routerId')} submitted={submitted} />
              <TransportAddressField
                label="Transport address"
                required
                {...field('transportAddress')}
                error={
                  (submitted && !values.transportAddress.trim() && 'Enter an address.') ||
                  ipAddressError(values.transportAddress)
                }
              />
            </SimpleGrid>
            <ListField
              label="Interfaces"
              required
              placeholder="eth1"
              suggestions={names}
              {...field('interfaces')}
              error={submitted && values.interfaces.length === 0 && 'Add at least one interface.'}
              hint="Those to the other routers of the MPLS network. MPLS is switched on there too."
            />
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

interface LdpRouterIdFieldProps {
  value: string
  onChange: (value: string) => void
  submitted: boolean
}

export function LdpRouterIdField({ value, submitted, ...props }: LdpRouterIdFieldProps) {
  return (
    <TextField
      label="Router ID"
      required
      placeholder="10.255.0.1"
      value={value}
      error={(submitted && !value.trim() && 'Enter a router ID.') || ipAddressError(value, 'IPv4')}
      hint="Identifies this router, so it has to be unique in the network. Usually the same as the transport address. A change restarts all sessions."
      {...props}
    />
  )
}
