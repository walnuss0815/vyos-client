import { Anchor, Group, NativeSelect, Paper, Stack, Text, Title } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AreaAction } from '../components/AreaLayout'
import CheckField from '../components/CheckField'
import Fact from '../components/Fact'
import InterfacesTable from '../components/InterfacesTable'
import LoadError from '../components/LoadError'
import LoadState from '../components/LoadState'
import RefreshControl from '../components/RefreshControl'
import Section from '../components/Section'
import UsageChart from '../components/UsageChart'
import { useConnections } from '../hooks/useConnections'
import { useInterfaceLinks } from '../hooks/useInterfaceLinks'
import { useHints } from '../hooks/useHints'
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

const NO_BREAK_SPACE = '\u00a0'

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
  // The problems themselves are below every page.
  const { unchecked } = useHints()

  const percentChart = {
    // Drops the history when live charts are turned off.
    key: String(liveCharts),
    live: liveCharts,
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

      {info.isError && <LoadError>Failed to load the VyOS version.</LoadError>}
      {resources.isError && <LoadError>Failed to load uptime, CPU, memory and storage.</LoadError>}
      {connections.isError && <LoadError>Failed to load the number of connections.</LoadError>}
      <Paper withBorder px="md" py="sm" mb="md">
        {/* The host name is in the menu, memory and storage are in the charts. */}
        <dl className="grid grid-cols-2 gap-x-2 gap-y-2 md:grid-cols-4">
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
            label="Connections"
            query={connections}
            value={connections.data?.count.toLocaleString('en')}
            detail={connections.maximum && `of ${connections.maximum.toLocaleString('en')}`}
          />
        </dl>
      </Paper>

      {unchecked.length > 0 && (
        <Text size="xs" c="dimmed" mb="md">
          Some states could not be checked: {unchecked.join(', ')}.
        </Text>
      )}

      <div className="mb-4 grid gap-4 md:grid-cols-3">
        <ChartPanel title="CPU load">
          <PercentChart {...percentChart} label="CPU load" value={uptime?.load1} />
        </ChartPanel>
        <ChartPanel title="Memory">
          <PercentChart
            {...percentChart}
            label="Memory used"
            value={memoryPercent}
            bytes={memory && { used: memory.usedBytes, total: memory.totalBytes }}
          />
        </ChartPanel>
        <ChartPanel title="Storage">
          <PercentChart
            {...percentChart}
            emptyLabel={percentChart.emptyLabel ?? (storage ? undefined : 'Unavailable')}
            label="Storage used"
            value={storagePercent}
            bytes={storage && { used: storage.usedBytes, total: storage.sizeBytes }}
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
  /** Whether to draw the history. The value is shown in any case. */
  live: boolean
  value: number | undefined
  updatedAt: number
  /** The amounts behind the percentage. */
  bytes?: { used: number; total: number }
  emptyLabel?: string
}

function PercentChart({ label, live, value, updatedAt, bytes, emptyLabel }: PercentChartProps) {
  const points = useSampleHistory(updatedAt, live ? value : undefined)
  const formatValue = (percent: number) =>
    bytes ? `${formatPercent(percent)} (${formatBytes((percent / 100) * bytes.total)})` : formatPercent(percent)
  const current =
    value !== undefined && formatPercent(value) + (bytes ? ` (${formatUsage(bytes.used, bytes.total).replaceAll(' ', NO_BREAK_SPACE)})` : '')
  return (
    <UsageChart
      series={[{ points, colorClassName: 'text-accent-500', label, formatValue, current: current || undefined }]}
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
