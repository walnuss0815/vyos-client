import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
import { asArray, child, childEntries, isRecord } from './configTree'
import { numberError } from './fieldChecks'
import type { ConfigOp } from './vyosApi'

export const VPP = 'VPP dataplane'

export const vppPath = (...rest: string[]) => ['vpp', ...rest]
const vppSettingsPath = (...rest: string[]) => vppPath('settings', ...rest)

/** Until 2026.02, VyOS had an early VPP with its options in other places. */
export function hasOldVpp(version = ''): boolean {
  const [, year, month] = /^(\d{4})\.(\d{2})/.exec(version) ?? []
  return year ? `${year}.${month}` < '2026.03' : /^1\./.test(version)
}

// --- settings ------------------------------------------------------------------

export interface VppCard {
  name: string
  rxQueues: string
  txQueues: string
  rxDescriptors: string
  txDescriptors: string
}

interface SettingsFields {
  cores: string
  rxMode: string
  pollSleep: string
  ipsec: boolean
  ignoreKernelRoutes: boolean
  unsupportedCards: boolean
  logLevel: string
  heapSize: string
  heapPage: string
  statsSize: string
  statsPage: string
  nodeCounters: boolean
  physmemSize: string
  buffers: string
  bufferSize: string
  bufferPage: string
  ipv6Heap: string
  ipv6Buckets: string
  macLimit: string
}

export interface VppSettings extends SettingsFields {
  cards: VppCard[]
}

const BLANK_SETTINGS: SettingsFields = {
  cores: '',
  rxMode: '',
  pollSleep: '',
  ipsec: false,
  ignoreKernelRoutes: false,
  unsupportedCards: false,
  logLevel: '',
  heapSize: '',
  heapPage: '',
  statsSize: '',
  statsPage: '',
  nodeCounters: false,
  physmemSize: '',
  buffers: '',
  bufferSize: '',
  bufferPage: '',
  ipv6Heap: '',
  ipv6Buckets: '',
  macLimit: '',
}

const RESOURCES = 'resource-allocation'

const SETTINGS_PATHS: FieldPaths<SettingsFields> = {
  cores: [RESOURCES, 'cpu-cores'],
  rxMode: ['interface-rx-mode'],
  pollSleep: ['poll-sleep-usec'],
  ipsec: ['ipsec-acceleration'],
  ignoreKernelRoutes: ['ignore-kernel-routes'],
  unsupportedCards: ['allow-unsupported-nics'],
  logLevel: ['logging', 'default-level'],
  heapSize: [RESOURCES, 'memory', 'main-heap-size'],
  heapPage: [RESOURCES, 'memory', 'main-heap-page-size'],
  statsSize: [RESOURCES, 'memory', 'stats', 'size'],
  statsPage: [RESOURCES, 'memory', 'stats', 'page-size'],
  nodeCounters: [RESOURCES, 'memory', 'stats', 'per-node-counters'],
  physmemSize: [RESOURCES, 'memory', 'physmem-max-size'],
  buffers: [RESOURCES, 'buffers', 'buffers-per-numa'],
  bufferSize: [RESOURCES, 'buffers', 'data-size'],
  bufferPage: [RESOURCES, 'buffers', 'page-size'],
  ipv6Heap: [RESOURCES, 'ipv6', 'heap-size'],
  ipv6Buckets: [RESOURCES, 'ipv6', 'hash-buckets'],
  macLimit: [RESOURCES, 'mac-limit'],
}

const CARDS = {
  id: 'name' as const,
  blank: { rxQueues: '', txQueues: '', rxDescriptors: '', txDescriptors: '' },
  fields: {
    rxQueues: ['num-rx-queues'],
    txQueues: ['num-tx-queues'],
    rxDescriptors: ['num-rx-desc'],
    txDescriptors: ['num-tx-desc'],
  },
}

export const blankCard = (): VppCard => ({ name: '', ...CARDS.blank })

export function parseVpp(vpp: unknown): VppSettings & { enabled: boolean } {
  const settings = child(vpp, 'settings')
  return {
    ...readFields(settings, BLANK_SETTINGS, SETTINGS_PATHS),
    enabled: isRecord(vpp) && Object.keys(vpp).length > 0,
    cards: readEntries<VppCard, 'name'>(child(settings, 'interface'), CARDS),
  }
}

export const vppSettingsToOps = (before: VppSettings, after: VppSettings): ConfigOp[] => [
  ...fieldOps<SettingsFields>(vppSettingsPath(), before, after, SETTINGS_PATHS),
  ...entryOps<VppCard, 'name'>({
    ...CARDS,
    path: vppSettingsPath('interface'),
    before: before.cards,
    after: after.cards,
  }),
]

// --- what VPP needs ------------------------------------------------------------

const MEGA = 2 ** 20
const GIGA = 2 ** 30
const UNITS: Record<string, number> = { '': 1, K: 2 ** 10, M: MEGA, G: GIGA }

/** The bytes of a size like 3G, or undefined if it isn't one. */
function sizeInBytes(text: string): number | undefined {
  const [, number, unit] = /^(\d+)([KMG]?)$/.exec(text.trim()) ?? []
  return number === undefined ? undefined : Number(number) * UNITS[unit]
}

/** The bytes of the main memory, also if its size isn't set. */
export const heapBytes = (heapSize: string) => sizeInBytes(heapSize) ?? 3 * GIGA

const numberOr = (text: string, other: number) => (/^\d+$/.test(text.trim()) ? Number(text) : other)

/** What VyOS calculates before it starts VPP, for a single NUMA node. */
export function vppNeeds(settings: VppSettings) {
  const { cards, buffers, bufferSize, bufferPage, heapSize, heapPage, statsSize, statsPage } = settings
  const cores = numberOr(settings.cores, 1)
  const descriptors = cards.reduce(
    (sum, card) =>
      sum +
      numberOr(card.rxQueues, 1) * numberOr(card.rxDescriptors, 1024) +
      numberOr(card.txQueues, cores) * numberOr(card.txDescriptors, 1024),
    cores * 256,
  )
  const minBuffers = Math.max(16384, Math.floor(descriptors * 2.5))

  const bytes: Record<string, number> = { '4K': 0, '2M': 0, '1G': 0 }
  const add = (page: string, size: number) => (bytes[page || '2M'] += size)
  const wholePages = (page: string, size: number) => {
    const one = sizeInBytes(page || '2M')!
    add(page, Math.ceil(size / one) * one)
  }
  add(bufferPage, numberOr(buffers, minBuffers) * numberOr(bufferSize, 2048))
  wholePages(heapPage, heapBytes(heapSize))
  wholePages(statsPage, sizeInBytes(statsSize) ?? 128 * MEGA)

  return {
    cores,
    minBuffers,
    pages2M: Math.ceil(bytes['2M'] / (2 * MEGA)),
    pages1G: Math.ceil(bytes['1G'] / GIGA),
  }
}

/** How many CPUs a list like 2-3,5 has. */
export function countCpus(list: string): number {
  return list
    .split(',')
    .filter((part) => part.trim() !== '')
    .map((part) => part.split('-').map(Number))
    .reduce((sum, [from, to = from]) => sum + to - from + 1, 0)
}

/** What the router still has to set aside for VPP. */
export function missingResources(
  needs: ReturnType<typeof vppNeeds>,
  reserved: { isolateCpus: string; pages2M: string; pages1G: string },
): string[] {
  const missing = (name: string, needed: number, has: number) =>
    has < needed && `${name}: at least ${needed}, now ${has}.`
  return [
    missing('Reserved CPUs', needs.cores, countCpus(reserved.isolateCpus)),
    missing('Memory pages of 2 MB', needs.pages2M, Number(reserved.pages2M)),
    missing('Memory pages of 1 GB', needs.pages1G, Number(reserved.pages1G)),
  ].filter((text) => text !== false)
}

// --- checks ----------------------------------------------------------------------

export function sizeError(input: string, atLeast = 0, page = ''): string | undefined {
  if (!input.trim()) return
  const size = sizeInBytes(input)
  if (size === undefined) return 'Enter a size like 512M or 3G.'
  if (size < atLeast) return `At least ${atLeast >= GIGA ? `${atLeast / GIGA}G` : `${atLeast / MEGA}M`}.`
  if (page && size < sizeInBytes(page)!) return `At least as big as its pages, ${page}.`
}

export const HEAP_MIN = GIGA
export const STATS_MIN = 128 * MEGA

/** The pages can also be too big for the size that VyOS uses by itself. */
export const pageError = (page: string, size: string, usual: string) =>
  page && !size.trim() && sizeInBytes(page)! > sizeInBytes(usual)! ? `Bigger than the usual size, ${usual}.` : undefined

export function queuesError(input: string, cores: string): string | undefined {
  const number = numberError(input, 1, 8192)
  if (number) return number
  const available = numberOr(cores, 1)
  if (Number(input) > available) return `Not more than the processor cores: ${available}.`
}

export function buffersError(input: string, minBuffers: number): string | undefined {
  if (['', 'auto'].includes(input.trim())) return
  return numberError(input, minBuffers, 4_294_967_295) && `Enter auto, or a number from ${minBuffers} for these cards.`
}

/** The bond or bridge outside of VPP that the card or one of its VLANs is in. */
export function kernelGroupOf(card: string, interfaces: unknown): string | undefined {
  return ['bonding', 'bridge']
    .flatMap((node) => childEntries(interfaces, node))
    .find(([, group]) => {
      const members = child(child(group, 'member'), 'interface')
      const names = isRecord(members) ? Object.keys(members) : asArray(members)
      return names.some((name) => name === card || name.startsWith(`${card}.`))
    })?.[0]
}

// --- Prometheus exporter -----------------------------------------------------------

export const vppExporterPath = () => ['service', 'monitoring', 'prometheus', 'vpp-exporter']

export const STAT_GROUPS = [
  'interfaces',
  'err',
  'buffer-pools',
  'system',
  'workers',
  'memory',
  'nodes',
  'nat44',
  'acl',
]

export interface VppExporter {
  port: string
  vrf: string
  groups: string[]
}

const EXPORTER_PATHS: FieldPaths<VppExporter> = { port: ['port'], vrf: ['vrf'], groups: ['stat-group'] }

export function parseVppExporter(service: unknown): VppExporter & { enabled: boolean } {
  const node = vppExporterPath().slice(1).reduce(child, service)
  return { ...readFields(node, { port: '', vrf: '', groups: [] }, EXPORTER_PATHS), enabled: node !== undefined }
}

export const vppExporterToOps = (before: VppExporter, after: VppExporter): ConfigOp[] =>
  fieldOps(vppExporterPath(), before, after, EXPORTER_PATHS)
