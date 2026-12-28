import { Anchor, Group, NativeSelect, Paper, Stack, Text, Title } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../components/AreaLayout'
import CheckField from '../components/CheckField'
import Fact from '../components/Fact'
import InterfacesTable from '../components/InterfacesTable'
import LoadError from '../components/LoadError'
import LoadState from '../components/LoadState'
import NeedsAttention from '../components/NeedsAttention'
import RefreshControl from '../components/RefreshControl'
import Section from '../components/Section'
import UsageChart from '../components/UsageChart'
import { useConnections } from '../hooks/useConnections'
import { useInterfaceLinks } from '../hooks/useInterfaceLinks'
import { useInterfaces } from '../hooks/useInterfaces'
import { DEFAULT_MAX_SAMPLES, useSampleHistory } from '../hooks/useSampleHistory'
import { useSystemInfo } from '../hooks/useSystemInfo'
import { useSystemResources } from '../hooks/useSystemResources'
import { formatBytes, formatThroughput, formatUsage } from '../lib/formatBytes'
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
  const connections = useConnections()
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

      {info.data?.loginBanner && (
        <Paper withBorder px="md" py="xs" mb="md">
          <Text size="sm" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {info.data.loginBanner}
          </Text>
        </Paper>
      )}

      {info.isError && <LoadError>Failed to load the host name and version.</LoadError>}
      {resources.isError && <LoadError>Failed to load uptime, CPU, memory and storage.</LoadError>}
      {connections.isError && <LoadError>Failed to load the number of connections.</LoadError>}
      <Paper withBorder px="md" py="sm" mb="md">
        {/* As wide as the content, so that all fit into one row on a wide screen. */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:flex sm:flex-wrap sm:gap-x-7 xl:justify-between xl:gap-x-4">
          <Fact className="sm:max-w-50 xl:max-w-28" label="Host name" query={info} value={info.data?.hostname} />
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
            // The load doesn't move the others when it gets a second digit.
            className="sm:min-w-36"
            label="Uptime"
            query={resources}
            value={uptime?.uptime}
            detail={uptime && `Load ${[uptime.load1, uptime.load5, uptime.load15].map(formatPercent).join(' / ')}`}
          />
          <Fact
            className="sm:max-w-50 xl:max-w-28"
            label="CPU"
            query={resources}
            value={cpu?.cores ? `${cpu.cores} ${cpu.cores === 1 ? 'core' : 'cores'}` : 'Unavailable'}
            detail={cpu?.model}
          />
          <Fact
            label="Memory"
            query={resources}
            value={memory && formatUsage(memory.usedBytes, memory.totalBytes)}
            detail={memoryPercent !== undefined && `${formatPercent(memoryPercent)} used`}
          />
          <Fact
            label="Storage"
            query={resources}
            value={storage ? formatUsage(storage.usedBytes, storage.sizeBytes) : 'Unavailable'}
            detail={storagePercent !== undefined && `${formatPercent(storagePercent)} used`}
          />
          <Fact
            label="Connections"
            query={connections}
            value={connections.data?.count.toLocaleString('en')}
            detail={connections.maximum && `of ${connections.maximum.toLocaleString('en')}`}
          />
        </dl>
      </Paper>

      <NeedsAttention />

      <div className="mb-4 grid gap-4 md:grid-cols-3">
        <ChartPanel title="CPU load">
          <PercentChart {...percentChart} label="CPU load" value={liveCharts ? uptime?.load1 : undefined} />
        </ChartPanel>
        <ChartPanel title="Memory">
          <PercentChart
            {...percentChart}
            label="Memory used"
            value={liveCharts ? memoryPercent : undefined}
            totalBytes={memory?.totalBytes}
          />
        </ChartPanel>
        <ChartPanel title="Storage">
          <PercentChart
            {...percentChart}
            emptyLabel={percentChart.emptyLabel ?? (storage ? undefined : 'Unavailable')}
            label="Storage used"
            value={liveCharts ? storagePercent : undefined}
            totalBytes={storage?.sizeBytes}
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
  /** What 100% is, to show the amount next to the percentage. */
  totalBytes?: number
  emptyLabel?: string
}

function PercentChart({ label, value, updatedAt, totalBytes, emptyLabel }: PercentChartProps) {
  const points = useSampleHistory(updatedAt, value)
  const formatValue = (percent: number) =>
    totalBytes ? `${formatPercent(percent)} (${formatBytes((percent / 100) * totalBytes)})` : formatPercent(percent)
  return (
    <UsageChart
      series={[{ points, colorClassName: 'text-accent-500', label, formatValue }]}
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
