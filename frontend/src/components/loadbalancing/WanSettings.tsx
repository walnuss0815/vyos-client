import { Alert, Stack } from '@mantine/core'
import { fieldOf } from '../../lib/formFields'
import { wanSettingsToOps, type WanSettings as Settings } from '../../lib/loadBalancingWanForm'
import type { QueuedNode } from '../../lib/queuedRows'
import CheckField from '../CheckField'
import SettingsForm from '../SettingsForm'
import TextField from '../TextField'

export default function WanSettings({ settings }: { settings: QueuedNode<Settings> }) {
  return (
    <SettingsForm
      target="WAN load balancing"
      saved={settings}
      committed={settings.committed}
      toOps={wanSettingsToOps}
    >
      {(form) => {
        const field = fieldOf(form)
        return (
          <Stack gap="sm">
            <CheckField label="No source NAT" {...field('disableSourceNat')} />
            {form.values.disableSourceNat && (
              <Alert color="yellow" py="xs">
                Balanced traffic then keeps its internal address, and replies don't find the way back. Only use this if
                you have your own source NAT rules for this traffic.
              </Alert>
            )}
            <CheckField label="Also balance traffic of the router itself" {...field('localTraffic')} />
            <CheckField
              label="Drop connections when an interface changes its state"
              {...field('flushConnections')}
              hint="Without this, connections stay on a failed interface until they time out. With it, they start again on a working one."
            />
            <CheckField
              label="Specific routes first"
              {...field('onlyDefaultRoute')}
              hint="Only balances traffic that would use the default route. Older versions of VyOS don't have this option."
            />
            <CheckField
              label="Sticky incoming connections"
              {...field('stickyInbound')}
              hint="Replies to a connection from outside leave through the interface it came in on."
            />
            <TextField
              label="Script"
              placeholder="/config/scripts/wan-changed.sh"
              {...field('hook')}
              error={/\s/.test(form.values.hook.trim()) && "Can't contain spaces."}
              hint="Runs when an interface fails or works again. The file has to exist on the router and be executable."
            />
          </Stack>
        )
      }}
    </SettingsForm>
  )
}
