import { fieldOps, readFields, type FieldPaths } from './configOps'
import { blankEapol, eapolOps, parseEapol, type EapolValues } from './eapol'
import { numberError } from './fieldChecks'
import { formatLinkSpeed } from './formatBytes'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'

/** The offloads by their names in the configuration, the common ones first. */
export const OFFLOADS = ['gro', 'gso', 'tso', 'sg', 'rx', 'rps', 'rfs', 'lro', 'hw-tc-offload'] as const
export type Offload = (typeof OFFLOADS)[number]

/** The options of `interrupt-coalescing` that are on or off. */
export const INTERRUPT_FLAGS = ['adaptive-rx', 'adaptive-tx', 'cqe-mode-rx', 'cqe-mode-tx'] as const
export type InterruptFlag = (typeof INTERRUPT_FLAGS)[number]

/** The other ones, with the largest number that VyOS accepts. */
export const INTERRUPT_LIMITS = {
  'rx-usecs': 16384,
  'rx-frames': 4294967295,
  'tx-usecs': 16384,
  'tx-frames': 4294967295,
  'rx-usecs-irq': 16384,
  'rx-frames-irq': 4294967295,
  'tx-usecs-irq': 16384,
  'tx-frames-irq': 4294967295,
  'pkt-rate-low': 4294967295,
  'rx-usecs-low': 16384,
  'rx-frame-low': 4294967295,
  'tx-usecs-low': 16384,
  'tx-frame-low': 4294967295,
  'pkt-rate-high': 4294967295,
  'rx-usecs-high': 16384,
  'rx-frame-high': 4294967295,
  'tx-usecs-high': 16384,
  'tx-frame-high': 4294967295,
  'sample-interval': 4294967295,
  'stats-block-usecs': 4294967295,
  'tx-aggr-max-bytes': 4294967295,
  'tx-aggr-max-frames': 4294967295,
  'tx-aggr-time-usecs': 16384,
}
export type InterruptNumber = keyof typeof INTERRUPT_LIMITS
export const INTERRUPT_NUMBERS = Object.keys(INTERRUPT_LIMITS) as InterruptNumber[]

export type Interrupts = Record<InterruptFlag, boolean> & Record<InterruptNumber, string>

export interface EthernetValues extends InterfaceOptions {
  speed: string
  duplex: string
  noFlowControl: boolean
  switchdev: boolean
  offloads: Record<Offload, boolean>
  ringRx: string
  ringTx: string
  interrupts: Interrupts
  evpnUplink: boolean
  eapol: EapolValues
}

const each = <K extends string, V>(keys: readonly K[], value: (key: K) => V) =>
  Object.fromEntries(keys.map((key) => [key, value(key)])) as Record<K, V>

const blankEthernet: EthernetValues = {
  ...blankInterfaceOptions,
  speed: '',
  duplex: '',
  noFlowControl: false,
  switchdev: false,
  offloads: each(OFFLOADS, () => false),
  ringRx: '',
  ringTx: '',
  interrupts: { ...each(INTERRUPT_FLAGS, () => false), ...each(INTERRUPT_NUMBERS, () => '') },
  evpnUplink: false,
  eapol: blankEapol,
}

type CardFields = Omit<EthernetValues, keyof InterfaceOptions | 'offloads' | 'interrupts' | 'eapol'>

const CARD_PATHS: FieldPaths<CardFields> = {
  speed: ['speed'],
  duplex: ['duplex'],
  noFlowControl: ['disable-flow-control'],
  switchdev: ['switchdev'],
  ringRx: ['ring-buffer', 'rx'],
  ringTx: ['ring-buffer', 'tx'],
  evpnUplink: ['evpn', 'uplink'],
}
const OFFLOAD_PATHS: FieldPaths<EthernetValues['offloads']> = each(OFFLOADS, (key) => ['offload', key])
const INTERRUPT_PATHS = each([...INTERRUPT_FLAGS, ...INTERRUPT_NUMBERS], (key) => [
  'interrupt-coalescing',
  key,
]) as FieldPaths<Interrupts>

export const ethernetFormat: InterfaceFormat<EthernetValues> = {
  blank: blankEthernet,
  parse: (node) => ({
    ...readFields<CardFields>(node, blankEthernet, CARD_PATHS),
    ...parseInterfaceOptions(node),
    offloads: readFields(node, blankEthernet.offloads, OFFLOAD_PATHS),
    interrupts: readFields(node, blankEthernet.interrupts, INTERRUPT_PATHS),
    eapol: parseEapol(node),
  }),
  toOps: (path, before = blankEthernet, after) =>
    withNode(path, before, [
      ...interfaceOptionOps(path, before, after),
      // VyOS checks the card for an empty `ring-buffer` or
      // `interrupt-coalescing` too, and can reject it.
      ...fieldOps<CardFields>(path, before, after, CARD_PATHS, [['ring-buffer'], ['evpn']]),
      ...fieldOps(path, before.offloads, after.offloads, OFFLOAD_PATHS, [['offload']]),
      ...fieldOps(path, before.interrupts, after.interrupts, INTERRUPT_PATHS, [['interrupt-coalescing']]),
      ...eapolOps(path, before.eapol, after.eapol),
    ]),
}

// --- speed -------------------------------------------------------------------

/** What to offer if the card doesn't say what it can do. */
const ALL_MODES = [
  '10/half',
  '10/full',
  '100/half',
  '100/full',
  ...['1000', '2500', '5000', '10000', '25000', '40000', '50000', '100000'].map((speed) => `${speed}/full`),
]

/** The speeds to choose from. `modes` are those of the card, once they are
 * known. VyOS doesn't have all that a card can. */
export const speedOptions = (modes?: string[]) =>
  modes ? modes.filter((mode) => ALL_MODES.includes(mode) || mode === '1000/half') : ALL_MODES

/** The fixed speed as one choice, such as "1000/full", or empty if the ports
 * agree on one by themselves. VyOS only accepts both or none. */
export const fixedSpeed = ({ speed, duplex }: Pick<EthernetValues, 'speed' | 'duplex'>) =>
  ['', 'auto'].includes(speed) ? '' : `${speed}/${duplex}`

export function withFixedSpeed(mode: string): Pick<EthernetValues, 'speed' | 'duplex'> {
  const [speed, duplex = ''] = mode.split('/')
  return { speed, duplex }
}

/** Such as "2.5 Gbit/s", with "half duplex" if it is. */
export function speedLabel(mode: string): string {
  const [speed, duplex] = mode.split('/')
  return formatLinkSpeed(Number(speed)) + (duplex === 'half' ? ', half duplex' : '')
}

/** `max` is the largest one of the card, if it is known. */
export function ringError(input: string, max = 16384): string | undefined {
  if (max === 0) return input.trim() ? 'The card has no ring buffers that can be changed.' : undefined
  return numberError(input, 80, max)
}
