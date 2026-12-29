import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { asString, child, childEntries } from './configTree'
import { isSecretName, type NameValueFormValues } from './containerForm'
import { quotesError } from './fieldChecks'
import { MASK_PLACEHOLDER } from './masking'
import type { ConfigOp } from './vyosApi'

export const telegrafPath = (...rest: string[]) => ['service', 'monitoring', 'telegraf', ...rest]

// --- where the values go --------------------------------------------------------

/** Every target has one secret: a password, a token or a client secret. */
interface WithSecret {
  secret: Secret
  isSet: { secret: boolean }
}

export interface InfluxdbValues extends WithSecret {
  url: string
  port: string
  organization: string
  bucket: string
  caCertificate: string
  certificate: string
  serverName: string
  noVerify: boolean
}

export interface PrometheusClientValues extends WithSecret {
  listenAddress: string
  port: string
  allowFrom: string[]
  username: string
  metricVersion: string
}

export interface LokiValues extends WithSecret {
  url: string
  port: string
  username: string
  metricNameLabel: string
}

export interface SplunkValues extends WithSecret {
  url: string
  noVerify: boolean
}

export interface AzureValues extends WithSecret {
  url: string
  database: string
  groupMetrics: string
  table: string
  clientId: string
  tenantId: string
}

export interface TelegrafTargets {
  'prometheus-client': PrometheusClientValues
  influxdb: InfluxdbValues
  loki: LokiValues
  splunk: SplunkValues
  'azure-data-explorer': AzureValues
}

export type TargetKind = keyof TelegrafTargets

interface TargetFormat<V extends WithSecret> {
  blank: V
  paths: FieldPaths<V> & { secret: string[] }
  /** See fieldOps. */
  nodes: string[][]
}

const NO_SECRET: WithSecret = { secret: undefined, isSet: { secret: false } }

const FORMATS: { [K in TargetKind]: TargetFormat<TelegrafTargets[K]> } = {
  'prometheus-client': {
    blank: { ...NO_SECRET, listenAddress: '', port: '', allowFrom: [], username: '', metricVersion: '' },
    paths: {
      listenAddress: ['listen-address'],
      port: ['port'],
      allowFrom: ['allow-from'],
      username: ['authentication', 'username'],
      secret: ['authentication', 'password'],
      metricVersion: ['metric-version'],
    },
    nodes: [['authentication']],
  },
  influxdb: {
    blank: {
      ...NO_SECRET,
      url: '',
      port: '',
      organization: '',
      bucket: '',
      caCertificate: '',
      certificate: '',
      serverName: '',
      noVerify: false,
    },
    paths: {
      url: ['url'],
      port: ['port'],
      organization: ['authentication', 'organization'],
      secret: ['authentication', 'token'],
      bucket: ['bucket'],
      caCertificate: ['tls', 'ca-certificate'],
      certificate: ['tls', 'certificate'],
      serverName: ['tls', 'server-name'],
      noVerify: ['tls', 'insecure'],
    },
    nodes: [['tls']],
  },
  loki: {
    blank: { ...NO_SECRET, url: '', port: '', username: '', metricNameLabel: '' },
    paths: {
      url: ['url'],
      port: ['port'],
      username: ['authentication', 'username'],
      secret: ['authentication', 'password'],
      metricNameLabel: ['metric-name-label'],
    },
    nodes: [['authentication']],
  },
  splunk: {
    blank: { ...NO_SECRET, url: '', noVerify: false },
    paths: { url: ['url'], secret: ['authentication', 'token'], noVerify: ['authentication', 'insecure'] },
    nodes: [],
  },
  'azure-data-explorer': {
    blank: { ...NO_SECRET, url: '', database: '', groupMetrics: '', table: '', clientId: '', tenantId: '' },
    paths: {
      url: ['url'],
      database: ['database'],
      groupMetrics: ['group-metrics'],
      table: ['table'],
      clientId: ['authentication', 'client-id'],
      tenantId: ['authentication', 'tenant-id'],
      secret: ['authentication', 'client-secret'],
    },
    nodes: [],
  },
}

export const TARGET_KINDS = Object.keys(FORMATS) as TargetKind[]

export const blankTarget = <K extends TargetKind>(kind: K): TelegrafTargets[K] => FORMATS[kind].blank

export const secretPath = (kind: TargetKind) => telegrafPath(kind, ...FORMATS[kind].paths.secret)

/** Whether there will be a secret after the change. */
export const hasSecretAfter = ({ secret, isSet }: WithSecret) =>
  secret === undefined ? isSet.secret : !!secret?.trim()

function parseTarget<K extends TargetKind>(telegraf: unknown, kind: K): TelegrafTargets[K] | undefined {
  const node = child(telegraf, kind)
  if (node === undefined) return undefined
  const { blank, paths } = FORMATS[kind]
  return {
    ...readFields(node, blank, paths),
    isSet: { secret: paths.secret.reduce(child, node) !== undefined },
  }
}

function targetOps<K extends TargetKind>(
  kind: K,
  before: TelegrafTargets[K] | undefined,
  after: TelegrafTargets[K] | undefined,
): ConfigOp[] {
  const path = telegrafPath(kind)
  if (!after) return before ? [{ op: 'delete', path }] : []
  const { blank, paths, nodes } = FORMATS[kind]
  // Without one, the node of the login is empty as soon as the user name is.
  const known = (values: TelegrafTargets[K]) =>
    before?.isSet.secret ? values : { ...values, secret: values.secret ?? null }
  const ops = fieldOps<TelegrafTargets[K]>(path, known(before ?? blank), known(after), paths, nodes)
  return !before && ops.length === 0 ? [{ op: 'set', path }] : ops
}

// --- everything else ------------------------------------------------------------

export const TELEGRAF_SOURCES = ['all', 'hardware-utilization', 'logs', 'network', 'system', 'telegraf']

/** Another router or program whose values Telegraf also collects. */
export interface TelegrafInput {
  name: string
  url: string
  username: string
  password: Secret
  noVerify: boolean
  isSet: { password: boolean }
}

interface TelegrafFields {
  vrf: string
  interval: string
  collectionJitter: string
  flushInterval: string
  flushJitter: string
  debug: boolean
  frrMetrics: boolean
  sources: string[]
}

export type TelegrafValues = TelegrafFields & {
  [K in TargetKind]: TelegrafTargets[K] | undefined
} & {
  inputs: TelegrafInput[]
  tags: NameValueFormValues[]
}

const BLANK: TelegrafFields = {
  vrf: '',
  interval: '',
  collectionJitter: '',
  flushInterval: '',
  flushJitter: '',
  debug: false,
  frrMetrics: false,
  sources: [],
}

const PATHS: FieldPaths<TelegrafFields> = {
  vrf: ['vrf'],
  interval: ['agent', 'interval'],
  collectionJitter: ['agent', 'collection-jitter'],
  flushInterval: ['agent', 'flush-interval'],
  flushJitter: ['agent', 'flush-jitter'],
  debug: ['agent', 'debug'],
  frrMetrics: ['frr-metrics'],
  sources: ['source'],
}

const INPUT_BLANK: Omit<TelegrafInput, 'name'> = {
  url: '',
  username: '',
  password: undefined,
  noVerify: false,
  isSet: { password: false },
}

export const blankInput = (): TelegrafInput => ({ name: '', ...INPUT_BLANK })

const INPUT = {
  id: 'name' as const,
  blank: INPUT_BLANK,
  fields: { url: ['url'], username: ['username'], password: ['password'], noVerify: ['insecure'] },
}

export const telegrafInputPath = (name: string) => telegrafPath('prometheus', 'input', name.trim())

export function parseTelegraf(node: unknown): TelegrafValues & { enabled: boolean } {
  const inputs = child(child(node, 'prometheus'), 'input')
  return {
    ...readFields(node, BLANK, PATHS),
    enabled: node !== undefined,
    'prometheus-client': parseTarget(node, 'prometheus-client'),
    influxdb: parseTarget(node, 'influxdb'),
    loki: parseTarget(node, 'loki'),
    splunk: parseTarget(node, 'splunk'),
    'azure-data-explorer': parseTarget(node, 'azure-data-explorer'),
    inputs: readEntries<TelegrafInput, 'name'>(inputs, INPUT).map((input) => ({
      ...input,
      isSet: { password: child(child(inputs, input.name), 'password') !== undefined },
    })),
    tags: childEntries(node, 'global-tag').map(([name, tag]) => ({
      name,
      value: isSecretName(name) ? undefined : (asString(child(tag, 'value')) ?? ''),
    })),
  }
}

export function telegrafToOps(before: TelegrafValues, after: TelegrafValues): ConfigOp[] {
  return [
    ...TARGET_KINDS.flatMap((kind) => targetOps(kind, before[kind], after[kind])),
    ...fieldOps<TelegrafFields>(telegrafPath(), before, after, PATHS),
    ...entryOps<TelegrafInput, 'name'>({
      path: telegrafPath('prometheus', 'input'),
      before: before.inputs,
      after: after.inputs,
      ...INPUT,
    }),
    ...entryOps<NameValueFormValues, 'name'>({
      path: telegrafPath('global-tag'),
      id: 'name',
      before: before.tags,
      after: after.tags,
      blank: { value: undefined },
      fields: { value: ['value'] },
    }),
  ]
}

/** Without a target, VyOS starts Telegraf again and again. */
export const hasTarget = (values: TelegrafValues) => TARGET_KINDS.some((kind) => values[kind] !== undefined)

/** Why VyOS would reject the values of the FRR exporter in Telegraf. */
export function frrMetricsProblem(
  telegraf: Pick<TelegrafValues, 'frrMetrics' | 'vrf'>,
  frrExporter: { enabled: boolean; vrf: string },
): string | undefined {
  if (!telegraf.frrMetrics) return
  if (!frrExporter.enabled) {
    return 'Telegraf passes on the values of the Prometheus FRR exporter, which is off. Switch it on, or clear "Also send the values of the FRR exporter" for Telegraf.'
  }
  if (telegraf.vrf.trim() !== frrExporter.vrf.trim()) {
    return 'Telegraf passes on the values of the Prometheus FRR exporter. For that, both need the same VRF.'
  }
}

// --- checks -----------------------------------------------------------------------

export function webAddressError(input: string): string | undefined {
  const url = input.trim()
  if (url.includes(MASK_PLACEHOLDER)) return 'Enter the user name and password again, or remove them with the @.'
  if (url && !/^https?:\/\/[^/\s]+\S*$/i.test(url)) return 'Enter an address like https://metrics.example.com.'
  return quotesError(url)
}

/** For an address that VyOS puts a port behind. `path` tells whether there
 * can be one. */
export function addressWithoutPortError(input: string, path: 'path' | 'no path'): string | undefined {
  const error = webAddressError(input)
  if (error || !input.trim()) return error
  const [, host, rest] = /^https?:\/\/([^/]*)(.*)$/i.exec(input.trim())!
  if (host.includes('@')) return 'Enter the login in its own fields.'
  if (/:\d*$/.test(host)) return 'Enter the port in its own field.'
  if (rest && path === 'no path') return 'Remove everything after the name of the server.'
}

/** For addresses that can't contain a login, because it has its own fields. */
export function addressWithoutLoginError(input: string): string | undefined {
  return (
    webAddressError(input) ??
    (/^https?:\/\/[^/]*@/i.test(input.trim()) ? 'Enter the login in its own fields.' : undefined)
  )
}

export function durationError(input: string, { zero = false } = {}): string | undefined {
  const value = input.trim()
  if (value && !(zero ? /^\d+[smh]$/ : /^[1-9]\d*[smh]$/).test(value)) return 'Enter a time like 30s, 5m or 1h.'
}

/** For what VyOS only accepts as letters, digits, - and _. */
export function wordError(input: string): string | undefined {
  if (input.trim() && !/^[-_a-zA-Z0-9]+$/.test(input.trim())) return 'VyOS only accepts letters, digits, - and _ here.'
}

export function influxTokenError(input: string): string | undefined {
  if (input.trim() && !/^[a-zA-Z0-9-_]{86}==$/.test(input.trim())) {
    return 'Enter all 88 characters of the token. It ends with ==.'
  }
}

export function influxOrganizationError(input: string): string | undefined {
  if (input.trim() && !/^[a-zA-Z][1-9a-zA-Z@_\-.]{2,50}$/.test(input.trim())) {
    return 'VyOS only accepts 3 to 51 letters, digits from 1 to 9 and @ _ - . here, with a letter first.'
  }
}

export const labelError = (input: string) =>
  input.trim() && !/^[-_a-zA-Z0-9][\w\-.+]*$/.test(input.trim()) ? 'Use only letters, digits and - _ . +.' : undefined
