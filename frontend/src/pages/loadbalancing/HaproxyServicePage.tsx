import { Badge, Stack } from '@mantine/core'
import { useParams } from 'react-router-dom'
import EntryPage from '../../components/EntryPage'
import LoadState from '../../components/LoadState'
import SettingsForm from '../../components/SettingsForm'
import { HaproxyServiceMainFields, HaproxyServiceMoreFields } from '../../components/loadbalancing/HaproxyServiceFields'
import { useHaproxyConfig } from '../../hooks/useHaproxyConfig'
import {
  BLANK_HAPROXY_SERVICE,
  haproxyServicePath,
  haproxyServiceToOps,
  parseHaproxyServices,
  type HaproxyService,
} from '../../lib/loadBalancingHaproxyForm'

export default function HaproxyServicePage() {
  const { name = '' } = useParams()
  const haproxy = useHaproxyConfig()
  const path = haproxyServicePath(name)
  const { committed } = haproxy.node(
    (tree) => parseHaproxyServices(tree).find((service) => service.name === name) ?? { ...BLANK_HAPROXY_SERVICE, name },
    path,
  )

  return (
    <LoadState
      loaded={haproxy.loaded}
      isError={haproxy.isError}
      error="Failed to load the load balancing configuration."
    >
      <EntryPage
        back={{ to: '/load-balancing/haproxy', label: 'HAProxy' }}
        kind="HAProxy service"
        name={name}
        row={haproxy.services.find((service) => service.name === name)}
        path={path}
        badges={<Badge color="gray">Service</Badge>}
      >
        {(row) => (
          <SettingsForm<HaproxyService>
            target={`HAProxy service ${name}`}
            long
            saved={row}
            committed={committed}
            toOps={haproxyServiceToOps}
          >
            {(form) => (
              <Stack gap="sm">
                <HaproxyServiceMainFields {...form} backends={haproxy.keptBackends} />
                <HaproxyServiceMoreFields {...form} backends={haproxy.keptBackends} />
              </Stack>
            )}
          </SettingsForm>
        )}
      </EntryPage>
    </LoadState>
  )
}
