import { isSecretName, type NameValueFormValues } from './containerForm'
import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { child, isRecord } from './configTree'
import type { ConfigOp } from './vyosApi'

export const KEYBOARD_LAYOUTS = ['us', 'uk', 'fr', 'de', 'es', 'fi', 'it', 'jp106', 'no', 'dk', 'se-latin1', 'dvorak']
export const PERFORMANCE_PROFILES = [
  'network-throughput',
  'network-latency',
  'power-save',
  'virtual-guest',
  'virtual-host',
]
export const CONSOLE_SPEEDS = ['115200', '57600', '38400', '19200', '9600', '4800', '2400', '1200']
export const LCD_MODELS = ['cfa-533', 'cfa-631', 'cfa-633', 'cfa-635', 'hd44780', 'sdec', 'mtc-s16209x']

export interface ConsoleDevice {
  name: string
  speed: string
  kernel: boolean
}

interface OptionFields {
  // Keyboard, time and start
  keyboardLayout: string
  timeFormat: string
  ctrlAltDelete: string
  startupBeep: boolean
  noUsbSuspend: boolean
  resizeRoot: boolean

  // Failures
  rebootOnPanic: boolean
  rebootOnUpgradeFailure: string
  watchdog: boolean
  watchdogModule: string
  watchdogTimeout: string
  watchdogShutdown: string
  watchdogReboot: string
  kdump: boolean
  kdumpMemory: string
  kdumpPath: string

  // Performance
  performance: string[]
  noPowerSaving: boolean
  amdPstate: string
  qat: boolean
  shmmax: string
  maxMapCount: string

  // Kernel
  noMitigations: boolean
  fips: boolean
  noMce: boolean
  noSoftlockup: boolean
  noNmiWatchdog: boolean
  noHpet: boolean
  quiet: boolean
  debugWireguard: boolean

  // CPUs and memory
  isolateCpus: string
  nohzFull: string
  rcuNoCbs: string
  noNumaBalancing: boolean
  pageSize: string
  pages2M: string
  pages1G: string

  // Connections of the router
  proxyUrl: string
  proxyPort: string
  proxyUsername: string
  proxyPassword: Secret
  httpAddress: string
  httpInterface: string
  sshAddress: string
  sshInterface: string

  // Console and display
  consolePowersave: boolean
  lcdModel: string
  lcdDevice: string

  // Log files
  messagesSize: string
  messagesCount: string
  atopSize: string
  atopCount: string
}

export interface SystemOptions extends OptionFields {
  consoleDevices: ConsoleDevice[]
  sysctl: NameValueFormValues[]
  isSet: { proxyPassword: boolean }
}

const BLANK: OptionFields = {
  keyboardLayout: '',
  timeFormat: '',
  ctrlAltDelete: '',
  startupBeep: false,
  noUsbSuspend: false,
  resizeRoot: false,
  rebootOnPanic: false,
  rebootOnUpgradeFailure: '',
  watchdog: false,
  watchdogModule: '',
  watchdogTimeout: '',
  watchdogShutdown: '',
  watchdogReboot: '',
  kdump: false,
  kdumpMemory: '',
  kdumpPath: '',
  performance: [],
  noPowerSaving: false,
  amdPstate: '',
  qat: false,
  shmmax: '',
  maxMapCount: '',
  noMitigations: false,
  fips: false,
  noMce: false,
  noSoftlockup: false,
  noNmiWatchdog: false,
  noHpet: false,
  quiet: false,
  debugWireguard: false,
  isolateCpus: '',
  nohzFull: '',
  rcuNoCbs: '',
  noNumaBalancing: false,
  pageSize: '',
  pages2M: '',
  pages1G: '',
  proxyUrl: '',
  proxyPort: '',
  proxyUsername: '',
  proxyPassword: undefined,
  httpAddress: '',
  httpInterface: '',
  sshAddress: '',
  sshInterface: '',
  consolePowersave: false,
  lcdModel: '',
  lcdDevice: '',
  messagesSize: '',
  messagesCount: '',
  atopSize: '',
  atopCount: '',
}

const KERNEL = ['option', 'kernel']
const HUGEPAGES = [...KERNEL, 'memory', 'hugepage-size']

const PATHS: FieldPaths<OptionFields> = {
  keyboardLayout: ['option', 'keyboard-layout'],
  timeFormat: ['option', 'time-format'],
  ctrlAltDelete: ['option', 'ctrl-alt-delete'],
  startupBeep: ['option', 'startup-beep'],
  noUsbSuspend: ['option', 'disable-usb-autosuspend'],
  resizeRoot: ['option', 'root-partition-auto-resize'],
  rebootOnPanic: ['option', 'reboot-on-panic'],
  rebootOnUpgradeFailure: ['option', 'reboot-on-upgrade-failure'],
  watchdog: ['watchdog'],
  watchdogModule: ['watchdog', 'module'],
  watchdogTimeout: ['watchdog', 'timeout'],
  watchdogShutdown: ['watchdog', 'shutdown-timeout'],
  watchdogReboot: ['watchdog', 'reboot-timeout'],
  kdump: ['option', 'kdump'],
  kdumpMemory: ['option', 'kdump', 'memory'],
  kdumpPath: ['option', 'kdump', 'dump-path'],
  performance: ['option', 'performance'],
  noPowerSaving: [...KERNEL, 'disable-power-saving'],
  amdPstate: [...KERNEL, 'amd-pstate-driver'],
  qat: ['acceleration', 'qat'],
  shmmax: ['option', 'resource-limits', 'shmmax'],
  maxMapCount: ['option', 'resource-limits', 'max-map-count'],
  noMitigations: [...KERNEL, 'disable-mitigations'],
  fips: ['option', 'fips'],
  noMce: [...KERNEL, 'disable-mce'],
  noSoftlockup: [...KERNEL, 'disable-softlockup'],
  noNmiWatchdog: [...KERNEL, 'cpu', 'disable-nmi-watchdog'],
  noHpet: [...KERNEL, 'disable-hpet'],
  quiet: [...KERNEL, 'quiet'],
  debugWireguard: [...KERNEL, 'debug', 'wireguard'],
  isolateCpus: [...KERNEL, 'cpu', 'isolate-cpus'],
  nohzFull: [...KERNEL, 'cpu', 'nohz-full'],
  rcuNoCbs: [...KERNEL, 'cpu', 'rcu-no-cbs'],
  noNumaBalancing: [...KERNEL, 'memory', 'disable-numa-balancing'],
  pageSize: [...KERNEL, 'memory', 'default-hugepage-size'],
  pages2M: [...HUGEPAGES, '2M', 'hugepage-count'],
  pages1G: [...HUGEPAGES, '1G', 'hugepage-count'],
  proxyUrl: ['proxy', 'url'],
  proxyPort: ['proxy', 'port'],
  proxyUsername: ['proxy', 'username'],
  proxyPassword: ['proxy', 'password'],
  httpAddress: ['option', 'http-client', 'source-address'],
  httpInterface: ['option', 'http-client', 'source-interface'],
  sshAddress: ['option', 'ssh-client', 'source-address'],
  sshInterface: ['option', 'ssh-client', 'source-interface'],
  consolePowersave: ['console', 'powersave'],
  lcdModel: ['lcd', 'model'],
  lcdDevice: ['lcd', 'device'],
  messagesSize: ['logs', 'logrotate', 'messages', 'max-size'],
  messagesCount: ['logs', 'logrotate', 'messages', 'rotate'],
  atopSize: ['logs', 'logrotate', 'atop', 'max-size'],
  atopCount: ['logs', 'logrotate', 'atop', 'rotate'],
}

/** An empty watchdog or kdump is switched on. The others mean nothing when
 * they are empty, but would make the page look as if it was used. */
const NODES = [
  ['watchdog'],
  ['option', 'kdump'],
  ['option', 'resource-limits'],
  ['option', 'http-client'],
  ['option', 'ssh-client'],
  ['acceleration'],
  ['proxy'],
  ['lcd'],
  ['logs'],
  [...HUGEPAGES, '2M'],
  [...HUGEPAGES, '1G'],
]

const CONSOLE: Pick<Parameters<typeof entryOps<ConsoleDevice, 'name'>>[0], 'id' | 'blank' | 'fields'> = {
  id: 'name',
  blank: { speed: '', kernel: false },
  fields: { speed: ['speed'], kernel: ['kernel'] },
}

export function parseSystemOptions(system: unknown): SystemOptions {
  return {
    ...readFields(system, BLANK, PATHS),
    consoleDevices: readEntries(child(child(system, 'console'), 'device'), CONSOLE),
    sysctl: readEntries<{ name: string; value: string }, 'name'>(child(child(system, 'sysctl'), 'parameter'), {
      id: 'name',
      blank: { value: '' },
      fields: { value: ['value'] },
    }).map(({ name, value }) => ({ name, value: isSecretName(name) ? undefined : value })),
    isSet: { proxyPassword: child(child(system, 'proxy'), 'password') !== undefined },
  }
}

export function systemOptionsToOps(before: SystemOptions, after: SystemOptions): ConfigOp[] {
  // Without a password, the node of both is empty as soon as the others are.
  const secret = (value: Secret) => (before.isSet.proxyPassword ? value : (value ?? null))
  return [
    ...fieldOps<OptionFields>(
      ['system'],
      { ...before, proxyPassword: secret(before.proxyPassword) },
      { ...after, ...switchedOff(after), proxyPassword: secret(after.proxyPassword) },
      PATHS,
      NODES,
    ),
    ...entryOps({
      ...CONSOLE,
      path: ['system', 'console', 'device'],
      before: before.consoleDevices,
      after: after.consoleDevices,
    }),
    ...entryOps<NameValueFormValues, 'name'>({
      path: ['system', 'sysctl', 'parameter'],
      before: before.sysctl,
      after: after.sysctl,
      id: 'name',
      blank: { value: undefined },
      fields: { value: ['value'] },
    }),
  ]
}

/** The options that go with a switch. */
function switchedOff({ watchdog, kdump }: SystemOptions): Partial<OptionFields> {
  return {
    ...(watchdog ? {} : { watchdogModule: '', watchdogTimeout: '', watchdogShutdown: '', watchdogReboot: '' }),
    ...(kdump ? {} : { kdumpMemory: '', kdumpPath: '' }),
  }
}

/** The nodes below `system` that this page shows. */
export const OPTION_NODES = ['option', 'console', 'lcd', 'logs', 'proxy', 'sysctl', 'acceleration', 'watchdog']

/** Whether any of them has settings. */
export function hasSystemOptions(system: unknown): boolean {
  const isUsed = (node: unknown): boolean => (isRecord(node) ? Object.keys(node).length > 0 : node !== undefined)
  return OPTION_NODES.some((name) => isUsed(child(system, name)))
}

// --- checks -------------------------------------------------------------------

/** CPUs like 1,3-5, in ascending order. */
export function cpuListError(input: string): string | undefined {
  const text = input.trim()
  if (!text) return
  const isList = /^\d{1,3}(-\d{1,3})?(,\d{1,3}(-\d{1,3})?)*$/.test(text)
  const ranges = text.split(',').map((part) => part.split('-').map(Number))
  const isSorted = ranges.every(
    ([from, to = from], i) => from <= to && to <= 511 && (i === 0 || from > ranges[i - 1].at(-1)!),
  )
  if (!isList || !isSorted) return 'Enter numbers and ranges in ascending order, like 1,3-5.'
}

export function autoNumberError(input: string, from: bigint, to: bigint): string | undefined {
  const text = input.trim()
  if (!text || text === 'auto') return
  if (!/^\d+$/.test(text) || BigInt(text) < from || BigInt(text) > to) return `Enter auto or a number from ${from} to ${to}.`
}

export function proxyErrors({ proxyUrl, proxyPort, proxyUsername, proxyPassword, isSet }: SystemOptions) {
  const hasPassword = proxyPassword ? true : proxyPassword === undefined && isSet.proxyPassword
  const hasUser = proxyUsername.trim() !== ''
  const used = proxyUrl.trim() !== '' || proxyPort.trim() !== '' || hasUser || hasPassword
  return {
    url: /^(https?:\/\/[a-z0-9.-]+)?$/.test(proxyUrl.trim())
      ? used && !proxyUrl.trim() && 'Enter the address of the proxy, or clear the other fields too.'
      : 'Enter an address in lower case and without a path, like http://proxy.example.com.',
    port: used && !proxyPort.trim() && 'Enter the port.',
    username: hasPassword && !hasUser && 'Needed together with a password.',
    password: hasUser && !hasPassword && 'Needed together with a user name.',
  }
}
