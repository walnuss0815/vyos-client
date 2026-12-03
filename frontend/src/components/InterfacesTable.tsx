import { useSort } from '../hooks/useSort'
import { formatBytes, formatThroughput } from '../lib/formatBytes'
import { isEthernetInterface } from '../lib/interfaceType'
import { compareNumbers, compareStrings, sortRows } from '../lib/sortable'
import type { InterfaceLink, NetworkInterface } from '../lib/vyosApi'
import { useLiveChartsStore } from '../store/liveCharts'
import SortableHeader from './SortableHeader'

const STATE_COLOR: Record<string, string> = {
  up: 'text-success-500',
  down: 'text-danger-500',
}

type SortColumn = 'name' | 'state' | 'mac' | 'mtu' | 'rate' | 'total' | 'link' | 'description'

const STATIC_COMPARATORS: Record<
  Exclude<SortColumn, 'rate' | 'link'>,
  (a: NetworkInterface, b: NetworkInterface) => number
> = {
  name: (a, b) => compareStrings(a.name, b.name),
  state: (a, b) => compareStrings(a.operState, b.operState),
  mac: (a, b) => compareStrings(a.mac ?? '', b.mac ?? ''),
  mtu: (a, b) => compareNumbers(a.mtu, b.mtu),
  total: (a, b) => compareNumbers(a.rxBytes ?? -1, b.rxBytes ?? -1),
  description: (a, b) => compareStrings(a.description ?? '', b.description ?? ''),
}

/** Link speed as network gear reports it: 1000 -> "1 Gbit/s". */
function formatLinkSpeed(mbps: number): string {
  return mbps < 1000 ? `${mbps} Mbit/s` : `${mbps / 1000} Gbit/s`
}

/** A download-over-upload pair; the arrows are hidden from screen
 * readers in favour of the spelled-out labels. */
function DownUp({ down, up, labels }: { down: string; up: string; labels: [string, string] }) {
  return (
    <>
      <div>
        <span aria-hidden="true">↓ </span>
        <span className="sr-only">{labels[0]} </span>
        <span>{down}</span>
      </div>
      <div>
        <span aria-hidden="true">↑ </span>
        <span className="sr-only">{labels[1]} </span>
        <span>{up}</span>
      </div>
    </>
  )
}

/** Renders live interface state (MAC, addresses, MTU, link state,
 * current rate, totals since the interface came up, link speed).
 * Shared by the Dashboard preview (sliced to the first 10) and the
 * full Interfaces page - kept as one component so both stay visually
 * consistent and a future column change only needs to happen once.
 * Rates come from the app-wide recording (useLiveChartsStore) and show
 * "—" while live charts are off; `links` only ever has Ethernet ports.
 * Sortable by every scalar column (not Addresses, which is
 * array-valued; Rate by download, Since up by received, Link by
 * speed); sort state is local and resets on remount, defaults to Name
 * ascending. */
export default function InterfacesTable({
  interfaces,
  links,
  linksLoading = false,
  compact = false,
}: {
  interfaces: NetworkInterface[]
  links?: Record<string, InterfaceLink>
  /** Shows "…" instead of "—" in Ethernet ports' Link cells. */
  linksLoading?: boolean
  /** Leaves out MAC and MTU, so the Dashboard preview fits without
   * scrolling sideways. */
  compact?: boolean
}) {
  const liveChartsEnabled = useLiveChartsStore((s) => s.enabled)
  const throughput = useLiveChartsStore((s) => s.throughput)
  const latestRate = (name: string) => (liveChartsEnabled ? throughput[name]?.at(-1) : undefined)

  const { sort, toggle } = useSort<SortColumn>('name')
  const compare =
    sort.column === 'rate'
      ? (a: NetworkInterface, b: NetworkInterface) =>
          compareNumbers(latestRate(a.name)?.rxBps ?? -1, latestRate(b.name)?.rxBps ?? -1)
      : sort.column === 'link'
        ? (a: NetworkInterface, b: NetworkInterface) =>
            compareNumbers(links?.[a.name]?.speedMbps ?? -1, links?.[b.name]?.speedMbps ?? -1)
        : STATIC_COMPARATORS[sort.column]
  const sorted = sortRows(interfaces, sort.direction, compare)

  return (
    <div className="overflow-x-auto rounded-xl border border-surface-border">
      <table className="w-full text-sm">
        <thead className="bg-surface-900 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <SortableHeader
              label="Interface"
              active={sort.column === 'name'}
              direction={sort.direction}
              onClick={() => toggle('name')}
            />
            <SortableHeader
              label="State"
              active={sort.column === 'state'}
              direction={sort.direction}
              onClick={() => toggle('state')}
            />
            {!compact && (
              <SortableHeader
                label="MAC"
                active={sort.column === 'mac'}
                direction={sort.direction}
                onClick={() => toggle('mac')}
              />
            )}
            <th className="px-3 py-2">Addresses</th>
            {!compact && (
              <SortableHeader
                label="MTU"
                active={sort.column === 'mtu'}
                direction={sort.direction}
                onClick={() => toggle('mtu')}
              />
            )}
            <SortableHeader
              label="Rate"
              active={sort.column === 'rate'}
              direction={sort.direction}
              onClick={() => toggle('rate')}
            />
            <SortableHeader
              label="Since up"
              active={sort.column === 'total'}
              direction={sort.direction}
              onClick={() => toggle('total')}
            />
            <SortableHeader
              label="Link"
              active={sort.column === 'link'}
              direction={sort.direction}
              onClick={() => toggle('link')}
            />
            <SortableHeader
              label="Description"
              active={sort.column === 'description'}
              direction={sort.direction}
              onClick={() => toggle('description')}
            />
          </tr>
        </thead>
        <tbody>
          {sorted.map((iface) => {
            const rate = latestRate(iface.name)
            const link = links?.[iface.name]
            return (
              <tr
                key={iface.name}
                className="border-t border-surface-border bg-surface-900/50 hover:bg-surface-800"
              >
                <td className="px-3 py-2 font-mono text-xs text-white">{iface.name}</td>
                <td className="px-3 py-2 font-mono text-xs">
                  <span className={STATE_COLOR[iface.operState] ?? 'text-slate-400'}>{iface.operState}</span>
                  {iface.adminState !== iface.operState && (
                    <span className="ml-1 text-slate-500">(admin: {iface.adminState})</span>
                  )}
                </td>
                {!compact && <td className="px-3 py-2 font-mono text-xs text-slate-400">{iface.mac || '—'}</td>}
                <td className="px-3 py-2 font-mono text-xs text-slate-400">
                  {iface.addresses.length > 0 ? (
                    <ul className="space-y-0.5">
                      {iface.addresses.map((a) => (
                        <li key={`${a.family}-${a.address}`}>
                          {a.address}/{a.prefixLen}
                          {a.scope !== 'global' && <span className="ml-1 text-slate-600">({a.scope})</span>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    '—'
                  )}
                </td>
                {!compact && <td className="px-3 py-2 font-mono text-xs text-slate-400">{iface.mtu}</td>}
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-400">
                  {rate ? (
                    <DownUp
                      down={formatThroughput(rate.rxBps)}
                      up={formatThroughput(rate.txBps)}
                      labels={['Download', 'Upload']}
                    />
                  ) : (
                    '—'
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-400">
                  {iface.rxBytes !== undefined && iface.txBytes !== undefined ? (
                    <DownUp
                      down={formatBytes(iface.rxBytes)}
                      up={formatBytes(iface.txBytes)}
                      labels={['Received', 'Sent']}
                    />
                  ) : (
                    '—'
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-slate-400">
                  {link?.speedMbps
                    ? `${formatLinkSpeed(link.speedMbps)}${link.duplex ? ` ${link.duplex}` : ''}`
                    : linksLoading && isEthernetInterface(iface.name)
                      ? '…'
                      : '—'}
                </td>
                <td className="px-3 py-2 text-xs text-slate-400">{iface.description || '—'}</td>
              </tr>
            )
          })}
          {interfaces.length === 0 && (
            <tr>
              <td colSpan={compact ? 7 : 9} className="px-3 py-6 text-center text-sm text-slate-500">
                No interfaces found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
