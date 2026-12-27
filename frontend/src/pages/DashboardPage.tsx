import { Alert, Anchor, Group, List, NativeSelect, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../components/AreaLayout'
import CheckField from '../components/CheckField'
import InterfacesTable from '../components/InterfacesTable'
import LoadError from '../components/LoadError'
import LoadState from '../components/LoadState'
import RefreshControl from '../components/RefreshControl'
import Section from '../components/Section'
import UsageChart from '../components/UsageChart'
import { useConfigWarnings } from '../hooks/useConfigWarnings'
import { useInterfaceLinks } from '../hooks/useInterfaceLinks'
import { useInterfaces } from '../hooks/useInterfaces'
import { DEFAULT_MAX_SAMPLES, useSampleHistory } from '../hooks/useSampleHistory'
import { useSystemInfo } from '../hooks/useSystemInfo'
import { useSystemResources } from '../hooks/useSystemResources'
import { formatBytes, formatThroughput } from '../lib/formatBytes'
import { isPhysicalInterface, isVlanInterface } from '../lib/interfaceType'
import { LIVE_CHART_REFETCH_MS, type ThroughputSample, useLiveChartsStore } from '../store/liveCharts'

const MAX_INTERFACES = 10

/** 5 minutes, as long as the samples are kept. */
const CHART_WINDOW_MS = DEFAULT_MAX_SAMPLES * LIVE_CHART_REFETCH_MS

// A fresh [] in the store selector would re-render forever.
const NO_SAMPLES: ThroughputSample[] = []

const formatPercent = (value: number) => `${Math.round(value)}%`

const percentOf = (used: number, total: number) => (total > 0 ? (used / total) * 100 : undefined)

export default function DashboardPage() {
  const liveCharts = useLiveChartsStore((s) => s.enabled)
  const setLiveCharts = useLiveChartsStore((s) => s.setEnabled)

  const info = useSystemInfo()
  const resources = useSystemResources(liveCharts ? LIVE_CHART_REFETCH_MS : undefined)
  // While live charts are on, useThroughputRecorder makes this faster.
  const interfaces = useInterfaces()
  const links = useInterfaceLinks()

  // Bridges, tunnels and the like would hide what matters at a glance.
  const shownInterfaces = interfaces.data?.filter(({ name }) => isPhysicalInterface(name) || isVlanInterface(name))

  const { uptime, cpu, memory, storage } = resources.data ?? {}
  const memoryPercent = memory && percentOf(memory.usedBytes, memory.totalBytes)
  const storagePercent = storage && percentOf(storage.usedBytes, storage.sizeBytes)

  const emptyLabel = ({ data, isError }: { data: unknown; isError: boolean }) => {
    if (!liveCharts) return 'Live charts are off'
    if (data === undefined) return isError ? 'Unable to load' : 'Loading…'
  }
  const percentChart = {
    // Drops the history when live charts are turned off.
    key: String(liveCharts),
    updatedAt: resources.dataUpdatedAt,
    emptyLabel: emptyLabel(resources),
  }

  return (
    <>
      <AreaAction>
        <Group className="gap-x-5 gap-y-1" justify="flex-end" maw={{ base: 200, sm: 'none' }}>
          <CheckField label="Live charts (2s)" value={liveCharts} onChange={setLiveCharts} />
          <RefreshControl />
        </Group>
      </AreaAction>

      {info.data?.configWarningsEnabled && <ProblemHints />}

      {info.data?.loginBanner && (
        <Paper withBorder px="md" py="xs" mb="md">
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {info.data.loginBanner}
          </Text>
        </Paper>
      )}

      {info.isError && <LoadError>Failed to load the host name and version.</LoadError>}
      {resources.isError && <LoadError>Failed to load uptime, CPU, memory and storage.</LoadError>}
      <Paper withBorder px="md" py="sm" mb="md">
        <SimpleGrid component="dl" cols={{ base: 2, sm: 3, md: 6 }} spacing="md" verticalSpacing="xs">
          <Fact label="Host name" query={info} value={info.data?.hostname} />
          <Fact
            label="VyOS version"
            query={info}
            value={
              info.data && (
                <Anchor component={Link} to="/system/images" inherit>
                  {info.data.version}
                </Anchor>
              )
            }
          />
          <Fact
            label="Uptime"
            query={resources}
            value={uptime?.uptime}
            detail={uptime && `Load ${[uptime.load1, uptime.load5, uptime.load15].map(formatPercent).join(' / ')}`}
          />
          <Fact
            label="CPU"
            query={resources}
            value={cpu?.cores ? `${cpu.cores} ${cpu.cores === 1 ? 'core' : 'cores'}` : 'Unavailable'}
            detail={cpu?.model}
          />
          <Fact
            label="Memory"
            query={resources}
            value={memory && `${formatBytes(memory.usedBytes)} / ${formatBytes(memory.totalBytes)}`}
            detail={memoryPercent !== undefined && `${formatPercent(memoryPercent)} used`}
          />
          <Fact
            label="Storage"
            query={resources}
            value={storage ? `${formatBytes(storage.usedBytes)} / ${formatBytes(storage.sizeBytes)}` : 'Unavailable'}
            detail={storagePercent !== undefined && `${formatPercent(storagePercent)} used`}
          />
        </SimpleGrid>
      </Paper>

      <div className="mb-4 grid gap-4 md:grid-cols-3">
        <ChartPanel title="CPU load">
          <PercentChart {...percentChart} label="CPU load" value={liveCharts ? uptime?.load1 : undefined} />
        </ChartPanel>
        <ChartPanel title="Memory">
          <PercentChart {...percentChart} label="Memory used" value={liveCharts ? memoryPercent : undefined} />
        </ChartPanel>
        <ChartPanel title="Storage">
          <PercentChart
            {...percentChart}
            emptyLabel={percentChart.emptyLabel ?? (storage ? undefined : 'Unavailable')}
            label="Storage used"
            value={liveCharts ? storagePercent : undefined}
          />
        </ChartPanel>
        <div className="md:col-span-3">
          <ThroughputPanel names={shownInterfaces?.map(({ name }) => name) ?? []} emptyLabel={emptyLabel(interfaces)} />
        </div>
      </div>

      <Section
        title="Interfaces"
        help="Only physical and VLAN interfaces."
        action={
          <Anchor component={Link} to="/interfaces" size="sm">
            All interfaces
          </Anchor>
        }
      >
        <LoadState
          loaded={shownInterfaces !== undefined}
          isError={interfaces.isError}
          error="Failed to load interfaces."
        >
          <InterfacesTable
            interfaces={shownInterfaces?.slice(0, MAX_INTERFACES) ?? []}
            links={links.data}
            linksLoading={links.isPending}
          />
          {shownInterfaces && shownInterfaces.length > MAX_INTERFACES && (
            <Text size="xs" c="dimmed" mt={6}>
              Showing {MAX_INTERFACES} of {shownInterfaces.length}.
            </Text>
          )}
        </LoadState>
      </Section>
    </>
  )
}

/** Shows nothing without a hint: that doesn't mean that all is well. */
function ProblemHints() {
  const { warnings, isError } = useConfigWarnings()

  return (
    <>
      {isError && <LoadError>Failed to check the configuration for warnings.</LoadError>}
      {warnings.length > 0 && (
        <Alert
          color="yellow"
          py="xs"
          mb="md"
          title={`${warnings.length} configuration ${warnings.length === 1 ? 'warning' : 'warnings'}`}
        >
          <List size="sm" listStyleType="disc">
            {warnings.map(({ id, message }) => (
              <List.Item key={id}>{message}</List.Item>
            ))}
          </List>
        </Alert>
      )}
    </>
  )
}

interface FactProps {
  label: string
  /** Where the value comes from. */
  query: { data: unknown; isError: boolean }
  value: ReactNode
  detail?: ReactNode
}

function Fact({ label, query, value, detail }: FactProps) {
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      <Text component="dt" size="xs" c="dimmed">
        {label}
      </Text>
      <Text component="dd" size="sm" fw={500}>
        {query.data !== undefined ? value : query.isError ? '—' : '…'}
      </Text>
      {detail && (
        <Text component="dd" size="xs" c="dimmed">
          {detail}
        </Text>
      )}
    </div>
  )
}

function ChartPanel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Paper component="section" aria-label={title} withBorder px="md" py="xs">
      <Stack gap={4}>
        <Group justify="space-between" wrap="nowrap" mih={30}>
          <Title order={2} size="h6">
            {title}
          </Title>
          {action}
        </Group>
        {children}
      </Stack>
    </Paper>
  )
}

interface PercentChartProps {
  label: string
  value: number | undefined
  updatedAt: number
  emptyLabel?: string
}

function PercentChart({ label, value, updatedAt, emptyLabel }: PercentChartProps) {
  const points = useSampleHistory(updatedAt, value)
  return (
    <UsageChart
      series={[{ points, colorClassName: 'text-accent-500', label, formatValue: formatPercent }]}
      max={100}
      windowMs={CHART_WINDOW_MS}
      ariaLabel="Last 5 minutes"
      emptyLabel={emptyLabel}
    />
  )
}

function ThroughputPanel({ names, emptyLabel }: { names: string[]; emptyLabel?: string }) {
  const [selected, setSelected] = useState<string>()
  const name = names.find((n) => n === selected) ?? names.at(0)
  const samples = useLiveChartsStore((s) => (name ? s.throughput[name] : undefined)) ?? NO_SAMPLES

  return (
    <ChartPanel
      title="Throughput"
      action={
        name && (
          <NativeSelect
            aria-label="Throughput interface"
            value={name}
            onChange={(e) => setSelected(e.target.value)}
            data={names}
          />
        )
      }
    >
      <UsageChart
        series={[
          {
            points: samples.map(({ t, rxBps }) => ({ t, v: rxBps })),
            colorClassName: 'text-accent-500',
            label: 'Download',
            formatValue: formatThroughput,
          },
          {
            points: samples.map(({ t, txBps }) => ({ t, v: txBps })),
            colorClassName: 'text-warning-500',
            label: 'Upload',
            formatValue: formatThroughput,
          },
        ]}
        windowMs={CHART_WINDOW_MS}
        ariaLabel={`${name}, last 5 minutes`}
        emptyLabel={emptyLabel ?? (name ? undefined : 'No interfaces')}
      />
    </ChartPanel>
  )
}
