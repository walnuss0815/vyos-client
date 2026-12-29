import { Alert, Anchor, Badge, Stack, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import DataTable, { type Column } from '../../components/DataTable'
import ServiceSwitch from '../../components/ServiceSwitch'
import StatusPanel from '../../components/StatusPanel'
import VppSettingsForm from '../../components/vpp/VppSettingsForm'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVpp, useVppStatus } from '../../hooks/useVpp'
import { compareNames } from '../../lib/sortable'
import { VPP, vppPath } from '../../lib/vppForm'
import type { VppStatus } from '../../lib/vyosApi'

const columns: Column<VppStatus['interfaces'][number]>[] = [
  { label: 'Interface', render: ({ name }) => name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
  { label: 'State', render: ({ up }) => <Badge color={up ? 'green' : 'red'}>{up ? 'Up' : 'Down'}</Badge> },
]

const To = ({ to, children }: { to: string; children: ReactNode }) => (
  <Anchor component={Link} to={to} inherit>
    {children}
  </Anchor>
)

export default function VppOverviewPage() {
  const vpp = useVpp()
  const { settings } = vpp
  const { committed } = settings
  const status = useVppStatus()
  const { connection } = useConnectionWarnings(useQueuedConfig('interfaces').data?.data)
  const own = committed.cards.map(({ name }) => connection(name)).find(Boolean)

  return (
    <Stack gap="lg">
      <div>
        <Text size="sm" mb="xs">
          VPP forwards packets much faster than Linux, in a program of its own that takes over whole network cards. Most
          routers don&apos;t need it: Linux is fast enough for lines of a few gigabits. It needs a card that it supports, at
          least 8 GB of memory and 4 processor cores, and keeps the cores that it gets fully busy all the time.
        </Text>
        <Alert color="yellow" py="xs" title="The firewall doesn't see traffic between cards of VPP">
          The same goes for NAT, QoS and the counters of the interfaces: they only see what goes to the router itself or
          to a card outside of VPP. Use the <To to="/system/vpp/acls">ACLs</To> and{' '}
          <To to="/system/vpp/nat44">NAT44</To> of VPP instead, and <To to="/system/vpp/traffic-export">IPFIX or sFlow</To>{' '}
          to see the traffic. There is no replacement for QoS.
        </Alert>
      </div>

      <StatusPanel
        query={status}
        error="Failed to load the state of VPP."
        notRunning={!committed.enabled && !status.data?.problem && 'VPP is not set up on the router.'}
      >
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

      <ServiceSwitch
        name={VPP}
        path={vppPath()}
        service={settings}
        start={(onClose) => <VppSettingsForm vpp={vpp} onClose={onClose} />}
        warning={[
          own && `${own} It stops for a moment.`,
          'The NAT and the ACLs of VPP go with it. Its cards return to Linux, where only the firewall and NAT of the router protect them.',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        <Text size="sm" c="dimmed">
          Every change of these settings restarts VPP: its cards pass no traffic for about 15 seconds.
        </Text>
        <VppSettingsForm vpp={vpp} />
      </ServiceSwitch>
    </Stack>
  )
}
