import { SimpleGrid } from '@mantine/core'
import { asNumberError } from '../../lib/bgpForm'
import { bgpSettingsToOps, type BgpSettings } from '../../lib/bgpSettingsForm'
import { ipAddressError } from '../../lib/fieldChecks'
import type { QueuedNode } from '../../lib/queuedRows'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'

interface BgpStartFormProps {
  root: string[]
  settings: QueuedNode<BgpSettings>
  onClose: () => void
}

/** What VyOS needs to switch BGP on. */
export default function BgpStartForm({ root, settings, onClose }: BgpStartFormProps) {
  return (
    <SettingsForm<BgpSettings>
      target="BGP"
      saved={settings}
      committed={settings.committed}
      toOps={(before, after) => bgpSettingsToOps(root, before, after)}
      onClose={onClose}
    >
      {({ values, update, submitted }) => (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SystemAsField value={values.systemAs} onChange={(value) => update('systemAs', value)} submitted={submitted} />
          <RouterIdField value={values.routerId} onChange={(value) => update('routerId', value)} />
        </SimpleGrid>
      )}
    </SettingsForm>
  )
}

interface FieldProps {
  value: string
  onChange: (value: string) => void
}

export function SystemAsField({ value, onChange, submitted }: FieldProps & { submitted: boolean }) {
  return (
    <TextField
      label="System AS"
      required
      inputMode="numeric"
      placeholder="64512"
      value={value}
      onChange={onChange}
      error={(submitted && !value.trim() && 'Enter the AS number.') || asNumberError(value)}
      hint="The number of your own network. Numbers from 64512 to 65534 are for private use."
    />
  )
}

export function RouterIdField({ value, onChange }: FieldProps) {
  return (
    <TextField
      label="Router ID"
      placeholder="automatic"
      value={value}
      onChange={onChange}
      error={ipAddressError(value, 'IPv4')}
      hint="Identifies this router, so it has to be unique among its neighbors. It looks like an IPv4 address, but doesn't have to be one of the router."
    />
  )
}
