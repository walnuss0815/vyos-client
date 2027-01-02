import { Badge, Stack } from '@mantine/core'
import { useParams } from 'react-router-dom'
import EntryPage from '../../components/EntryPage'
import LoadState from '../../components/LoadState'
import SettingsForm from '../../components/SettingsForm'
import { HaproxyBackendMainFields, HaproxyBackendMoreFields } from '../../components/loadbalancing/HaproxyBackendFields'
import { BackendServers, HaproxyStateBadge } from '../../components/loadbalancing/HaproxyState'
import { useHaproxyConfig } from '../../hooks/useHaproxyConfig'
import { useHAProxyStatus } from '../../hooks/useHAProxyStatus'
import {
  BLANK_HAPROXY_BACKEND,
  haproxyBackendPath,
  haproxyBackendToOps,
  parseHaproxyBackends,
  type HaproxyBackend,
} from '../../lib/loadBalancingHaproxyForm'

export default function HaproxyBackendPage() {
  const { name = '' } = useParams()
  const haproxy = useHaproxyConfig()
  const status = useHAProxyStatus(haproxy.isOn)
  const state = status.data?.find((row) => row.proxyName === name && row.role === 'BACKEND')
  const path = haproxyBackendPath(name)
  const { committed } = haproxy.node(
    (tree) => parseHaproxyBackends(tree).find((backend) => backend.name === name) ?? { ...BLANK_HAPROXY_BACKEND, name },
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
        kind="HAProxy backend"
        name={name}
        row={haproxy.backends.find((backend) => backend.name === name)}
        path={path}
        badges={
          <>
            <Badge color="gray">Backend</Badge>
            {state && <HaproxyStateBadge status={state.status} />}
          </>
        }
        warning={haproxy.backendWarning(name)}
      >
        {(row) => (
          <>
            {haproxy.isOn && row.queued !== 'new' && <BackendServers name={name} query={status} />}
            <SettingsForm<HaproxyBackend>
              target={`HAProxy backend ${name}`}
              long
              saved={row}
              committed={committed}
              toOps={haproxyBackendToOps}
            >
              {(form) => (
                <Stack gap="sm">
                  <HaproxyBackendMainFields {...form} services={haproxy.keptServices} />
                  <HaproxyBackendMoreFields {...form} services={haproxy.keptServices} />
                </Stack>
              )}
            </SettingsForm>
          </>
        )}
      </EntryPage>
    </LoadState>
  )
}
