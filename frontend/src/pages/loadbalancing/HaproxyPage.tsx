import { Anchor, Badge, Button } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import DeleteAction from '../../components/DeleteAction'
import EntryDrawer from '../../components/EntryDrawer'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import StatusPanel from '../../components/StatusPanel'
import { HaproxyStateBadge } from '../../components/loadbalancing/HaproxyState'
import { HaproxyBackendMainFields } from '../../components/loadbalancing/HaproxyBackendFields'
import { HaproxyServiceMainFields } from '../../components/loadbalancing/HaproxyServiceFields'
import HaproxySettings from '../../components/loadbalancing/HaproxySettings'
import { useHaproxyConfig } from '../../hooks/useHaproxyConfig'
import { useHAProxyStatus } from '../../hooks/useHAProxyStatus'
import {
  BLANK_HAPROXY_BACKEND,
  BLANK_HAPROXY_SERVICE,
  describeHaproxyRule,
  haproxyBackendPath,
  haproxyBackendToOps,
  haproxyNameError,
  haproxyPath,
  haproxyServicePath,
  haproxyServiceToOps,
  parseHaproxySettings,
  type HaproxyBackend,
  type HaproxyService,
} from '../../lib/loadBalancingHaproxyForm'
import type { Queued } from '../../lib/queuedRows'
import { compareNames } from '../../lib/sortable'
import type { HAProxyStatusRow } from '../../lib/vyosApi'
import { toggleDeletion } from '../../store/pendingChanges'

const statusColumns: Column<HAProxyStatusRow>[] = [
  { label: 'Name', render: (row) => row.proxyName, mono: true },
  { label: 'Part', render: (row) => PARTS[row.role] ?? `server ${row.role}` },
  { label: 'State', render: ({ status }) => <HaproxyStateBadge status={status} /> },
  { label: 'Requests per second', render: (row) => row.reqRate },
  { label: 'Response time', render: (row) => row.respTime },
  { label: 'Last change', render: (row) => row.lastChange && `${row.lastChange} ago` },
]

const PARTS: Record<string, string> = { FRONTEND: 'service', BACKEND: 'backend' }

const serviceColumns: Column<HaproxyService>[] = [
  {
    label: 'Name',
    render: ({ name }) => <EntryLink kind="services" name={name} />,
    compare: (a, b) => compareNames(a.name, b.name),
    mono: true,
  },
  {
    label: 'Port',
    render: ({ listeners, port }) =>
      port + (listeners.length > 0 ? ` on ${listeners.map(({ address }) => address).join(', ')}` : ''),
    mono: true,
  },
  { label: 'Mode', render: describeMode },
  { label: 'Backends', render: ({ backends }) => backends.join(', ') || 'none', mono: true },
  { label: 'Rules', render: ({ rules }) => rules.map(describeHaproxyRule).join('; '), mono: true },
  { label: 'Description', render: ({ description }) => description },
]

function describeMode({ mode, certificates }: HaproxyService) {
  if (certificates.length === 0) return mode || 'http'
  return mode === 'tcp' ? 'tcp, encrypted' : 'https'
}

function EntryLink({ kind, name }: { kind: 'services' | 'backends'; name: string }) {
  return (
    <Anchor
      component={Link}
      to={`/load-balancing/haproxy/${kind}/${encodeURIComponent(name)}`}
      inherit
      className="lg:whitespace-nowrap"
    >
      {name}
    </Anchor>
  )
}

export default function HaproxyPage() {
  const haproxy = useHaproxyConfig()
  const { services, backends, usersOf } = haproxy
  const status = useHAProxyStatus(haproxy.isOn)
  const [adding, setAdding] = useState<'service' | 'backend'>()

  const backendColumns: Column<HaproxyBackend>[] = [
    {
      label: 'Name',
      render: ({ name }) => <EntryLink kind="backends" name={name} />,
      compare: (a, b) => compareNames(a.name, b.name),
      mono: true,
    },
    {
      label: 'Servers',
      render: ({ servers }) =>
        servers
          .map(({ name, address, port, backup }) => `${name} ${address}:${port}${backup ? ' (backup)' : ''}`)
          .join(', '),
      mono: true,
    },
    { label: 'Mode', render: ({ mode, balance }) => `${mode || 'http'}, ${balance || 'round-robin'}` },
    { label: 'Used by', render: ({ name }) => usersOf(name) || 'nothing' },
    { label: 'Description', render: ({ description }) => description },
  ]

  const close = () => setAdding(undefined)

  const addService = <Button onClick={() => setAdding('service')}>Add service</Button>

  const addBackend = <Button onClick={() => setAdding('backend')}>Add backend</Button>

  return (
    <LoadState
      loaded={haproxy.loaded}
      isError={haproxy.isError}
      error="Failed to load the load balancing configuration."
    >
      <CommitProblems problems={haproxy.problems}>
        <Button
          variant="default"
          size="compact-xs"
          mt="xs"
          onClick={() => toggleDeletion(haproxy.queued, haproxyPath(), 'HAProxy')}
        >
          Remove HAProxy
        </Button>
      </CommitProblems>
      <StatusPanel
        query={status}
        error="Failed to load the HAProxy status."
        notRunning={!haproxy.isOn && 'HAProxy is not set up on the router.'}
      >
        {(rows) => (
          <DataTable
            rows={rows}
            rowKey={(row) => `${row.proxyName} ${row.role}`}
            columns={statusColumns}
            empty="No status yet."
          />
        )}
      </StatusPanel>

      <Section
        title="Services"
        help="What clients connect to. A service passes their requests on to a backend."
        action={addService}
      >
        <DataTable
          rows={services}
          rowKey={({ name }) => name}
          columns={serviceColumns}
          actions={(row) => (
            <DeleteAction row={row} path={haproxyServicePath(row.name)} target={`HAProxy service ${row.name}`} />
          )}
          empty="No services yet."
          emptyAction={addService}
        />
      </Section>

      <Section
        title="Backends"
        help="The servers that answer the requests."
        action={addBackend}
      >
        <DataTable
          rows={backends}
          rowKey={({ name }) => name}
          columns={backendColumns}
          badges={({ name, queued }: Queued<HaproxyBackend>) =>
            queued === 'deleted' && usersOf(name) && <Badge color="red">Still in use</Badge>
          }
          actions={(row) => (
            <DeleteAction
              row={row}
              path={haproxyBackendPath(row.name)}
              target={`HAProxy backend ${row.name}`}
              warning={haproxy.backendWarning(row.name)}
            />
          )}
          empty="No backends yet."
          emptyAction={addBackend}
        />
      </Section>

      <Section title="Settings">
        <HaproxySettings settings={haproxy.node(parseHaproxySettings, haproxyPath())} />
      </Section>

      {adding === 'service' && (
        <EntryDrawer
          noun="HAProxy service"
          blank={BLANK_HAPROXY_SERVICE}
          rows={services}
          toOps={haproxyServiceToOps}
          namePlaceholder="web"
          nameHint="All other settings are on the page of the service, also before you commit it."
          checkName={haproxyNameError}
          onClose={close}
        >
          {(form) => (
            <>
              <HaproxyServiceMainFields {...form} backends={haproxy.keptBackends} />
            </>
          )}
        </EntryDrawer>
      )}
      {adding === 'backend' && (
        <EntryDrawer
          noun="HAProxy backend"
          blank={BLANK_HAPROXY_BACKEND}
          rows={backends}
          toOps={haproxyBackendToOps}
          namePlaceholder="webservers"
          nameHint="All other settings are on the page of the backend, also before you commit it."
          checkName={haproxyNameError}
          onClose={close}
        >
          {(form) => (
            <>
              <HaproxyBackendMainFields {...form} services={haproxy.keptServices} />
            </>
          )}
        </EntryDrawer>
      )}
    </LoadState>
  )
}
