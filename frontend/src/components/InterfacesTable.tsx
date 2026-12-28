import { Badge, Text } from '@mantine/core'
import { Fragment } from 'react'
import { formatBytes, formatThroughput } from '../lib/formatBytes'
import { formatValidity } from '../lib/interfaceState'
import { isEthernetInterface } from '../lib/interfaceType'
import { compareNames, compareNumbers, compareStrings } from '../lib/sortable'
import type { InterfaceLink, NetworkInterface } from '../lib/vyosApi'
import { useLiveChartsStore } from '../store/liveCharts'
import DataTable, { type Column } from './DataTable'
import InfoTooltip from './InfoTooltip'

const STATE_COLORS: Record<string, string> = { up: 'green', down: 'red' }

interface InterfacesTableProps {
  interfaces: NetworkInterface[]
  /** Only has Ethernet ports. */
  links?: Record<string, InterfaceLink>
  /** Shows "…" as the link of Ethernet ports. */
  linksLoading?: boolean
}

/** The live state of interfaces. The rates come from the live charts, so
 * there are none while those are off. */
export default function InterfacesTable({ interfaces, links, linksLoading }: InterfacesTableProps) {
  const liveChartsEnabled = useLiveChartsStore((s) => s.enabled)
  const throughput = useLiveChartsStore((s) => s.throughput)
  const rateOf = ({ name }: NetworkInterface) => (liveChartsEnabled ? throughput[name]?.at(-1) : undefined)

  function describeLink({ name }: NetworkInterface) {
    const link = links?.[name]
    if (link?.speedMbps) {
      return (
        <>
          <span className="whitespace-nowrap">{formatLinkSpeed(link.speedMbps)}</span> {link.duplex}
        </>
      )
    }
    return linksLoading && isEthernetInterface(name) && '…'
  }

  const columns: Column<NetworkInterface>[] = [
    { label: 'Interface', render: (iface) => iface.name, compare: (a, b) => compareNames(a.name, b.name), mono: true },
    { label: 'State', render: describeState, compare: (a, b) => compareStrings(a.operState, b.operState) },
    { label: 'MAC', render: (iface) => iface.mac, compare: (a, b) => compareStrings(a.mac ?? '', b.mac ?? ''), mono: true },
    { label: 'Addresses', render: describeAddresses, mono: true },
    { label: 'MTU', render: (iface) => iface.mtu, compare: (a, b) => compareNumbers(a.mtu, b.mtu), mono: true },
    {
      label: 'Rate',
      render: (iface) => {
        const rate = rateOf(iface)
        return (
          rate && (
            <DownUp
              down={formatThroughput(rate.rxBps)}
              up={formatThroughput(rate.txBps)}
              labels={['Download', 'Upload']}
            />
          )
        )
      },
      compare: (a, b) => compareNumbers(rateOf(a)?.rxBps ?? -1, rateOf(b)?.rxBps ?? -1),
      mono: true,
    },
    {
      label: 'Since up',
      render: ({ rxBytes, txBytes }) =>
        rxBytes !== undefined &&
        txBytes !== undefined && (
          <DownUp down={formatBytes(rxBytes)} up={formatBytes(txBytes)} labels={['Received', 'Sent']} />
        ),
      compare: (a, b) => compareNumbers(a.rxBytes ?? -1, b.rxBytes ?? -1),
      mono: true,
    },
    {
      label: 'Link',
      render: describeLink,
      compare: (a, b) => compareNumbers(links?.[a.name]?.speedMbps ?? -1, links?.[b.name]?.speedMbps ?? -1),
      mono: true,
    },
    {
      label: 'Description',
      render: (iface) => iface.description,
      compare: (a, b) => compareStrings(a.description ?? '', b.description ?? ''),
    },
  ]

  return (
    <DataTable
      rows={interfaces}
      rowKey={(iface) => iface.name}
      columns={columns}
      empty="No interfaces found."
    />
  )
}

/** Short, so that the column stays narrow: 1.2K. */
const formatCount = new Intl.NumberFormat('en', { notation: 'compact' }).format

function describeState({ operState, adminState, ...counters }: NetworkInterface) {
  const errors = (counters.rxErrors ?? 0) + (counters.txErrors ?? 0)
  const dropped = (counters.rxDropped ?? 0) + (counters.txDropped ?? 0)
  return (
    <>
      <Badge color={STATE_COLORS[operState] ?? 'gray'} miw="max-content">
        {operState}
      </Badge>
      {adminState !== operState && (
        <>
          {' '}
          <Text span size="xs" c="dimmed" className="whitespace-nowrap">
            (admin: {adminState})
          </Text>
        </>
      )}
      {errors > 0 && (
        <>
          {' '}
          {/* Reaches into the padding of the cell: the table has no space left. */}
          <Badge color="yellow" miw="max-content" px={5} mr={-10}>
            {formatCount(errors)} {errors === 1 ? 'error' : 'errors'}
          </Badge>
        </>
      )}
      {dropped > 0 && (
        <Text span size="xs" c="dimmed" className="block">
          {formatCount(dropped)} dropped
        </Text>
      )}
    </>
  )
}

function describeAddresses({ addresses }: NetworkInterface) {
  return (
    addresses.length > 0 &&
    addresses.map(({ family, address, prefixLen, scope, validSeconds }) => (
      <span key={`${family}-${address}`} className="block">
        {/* Lets a long IPv6 address wrap. */}
        {address.split(':').map((part, i) => (
          <Fragment key={i}>
            {i > 0 && ':'}
            {i > 0 && <wbr />}
            {part}
          </Fragment>
        ))}
        /{prefixLen}
        {scope !== 'global' && ` (${scope})`}
        {validSeconds !== undefined && (
          <>
            {' '}
            <InfoTooltip text={`Assigned for a limited time, valid for another ${formatValidity(validSeconds)}.`} />
          </>
        )}
      </span>
    ))
  )
}

/** Link speed as network gear reports it: 1000 -> "1 Gbit/s". */
function formatLinkSpeed(mbps: number): string {
  return mbps < 1000 ? `${mbps} Mbit/s` : `${mbps / 1000} Gbit/s`
}

/** Screen readers get the labels instead of the arrows. */
function DownUp({ down, up, labels }: { down: string; up: string; labels: [string, string] }) {
  return (
    <>
      <span className="whitespace-nowrap">
        <span aria-hidden>↓ </span>
        <span className="sr-only">{labels[0]} </span>
        <span>{down}</span>
      </span>{' '}
      <span className="whitespace-nowrap">
        <span aria-hidden>↑ </span>
        <span className="sr-only">{labels[1]} </span>
        <span>{up}</span>
      </span>
    </>
  )
}
