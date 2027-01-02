import { Alert, Badge, Stack } from '@mantine/core'
import DataTable, { type Column } from '../../components/DataTable'
import Section from '../../components/Section'
import ServiceSwitch from '../../components/ServiceSwitch'
import StatusPanel from '../../components/StatusPanel'
import FirewallBlind from '../../components/vpp/FirewallBlind'
import VppSettingsForm from '../../components/vpp/VppSettingsForm'
import { UNKNOWN_CONNECTION, useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVpp, useVppStatus } from '../../hooks/useVpp'
import { compareNames } from '../../lib/sortable'
import { VPP, vppPath } from '../../lib/vppForm'
import type { VppStatus } from '../../lib/vyosApi'

/** VyOS doesn't know whether the other side of a tunnel answers. */
const isTunnel = (name: string) => /^vpp(gre|ipip|vxlan)\d/.test(name)

const columns: Column<VppStatus['interfaces'][number]>[] = [
  { label: 'Interface', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  {
    label: 'State',
    render: ({ name, up }) => (
      <Badge color={up ? (isTunnel(name) ? 'gray' : 'green') : 'red'}>{up ? 'Up' : 'Down'}</Badge>
    ),
  },
]

export default function VppOverviewPage() {
  const vpp = useVpp()
  const { settings } = vpp
  const { committed } = settings
  const status = useVppStatus()
  const { connection, unknown, loading } = useConnectionWarnings(useQueuedConfig('interfaces').data?.data)
  const own = committed.cards.map(({ name }) => connection(name)).find(Boolean)
  const isUnknown = !own && committed.cards.some(({ name }) => unknown(name))

  // Only while VPP runs, or VyOS reports a problem with it.
  const state = (committed.enabled || status.data?.problem) && (
    <StatusPanel query={status} error="Failed to load the state of VPP.">
      {({ problem, interfaces }) => (
        <Stack gap="xs">
          {problem && (
            <Alert color="red" py="xs" title="VyOS reports a problem" style={{ whiteSpace: 'pre-line' }}>
              {problem}
            </Alert>
          )}
          {interfaces.length > 0 && (
            <DataTable
              rows={interfaces}
              rowKey={({ name }) => name}
              columns={columns}
              empty="VPP has no interfaces."
            />
          )}
        </Stack>
      )}
    </StatusPanel>
  )

  return (
    <Stack gap="lg">
      <ServiceSwitch
        name={VPP}
        path={vppPath()}
        service={settings}
        locked={loading}
        start={(onClose) => <VppSettingsForm vpp={vpp} onClose={onClose} />}
        warning={[
          own && `${own} It stops for a moment.`,
          isUnknown && `${UNKNOWN_CONNECTION} If it is a card of VPP, you lose access for a moment.`,
          'The NAT and the ACLs of VPP go with it. Its cards return to Linux, where only the firewall and NAT of the router protect them.',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <FirewallBlind />
        {state}
        <Section title="Settings">
          <VppSettingsForm vpp={vpp} />
        </Section>
      </ServiceSwitch>
      {!settings.enabled && state}
    </Stack>
  )
}
