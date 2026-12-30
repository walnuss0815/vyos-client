import { entryOps, fieldOps, readEntries, readFields, type FieldPaths, type Secret } from './configOps'
import { asArray, asString, child, childEntries, entriesOf } from './configTree'
import { countryName } from './countries'
import { numberError } from './fieldChecks'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'
import { interfacePath } from './interfaceParse'
import type { Queued } from './queuedRows'
import type { ConfigOp } from './vyosApi'
import { isSince } from './vyosVersion'

export const wirelessPath = (name: string, ...rest: string[]) => [...interfacePath('wireless', name), ...rest]

// --- country -----------------------------------------------------------------

export const COUNTRY_PATH = ['system', 'wireless', 'country-code']

/** The codes that VyOS accepts for Wi-Fi. */
const COUNTRY_CODES = `
  ad ae af ai al am an ar as at au aw az ba bb bd be bf bg bh bl bm bn bo br bs bt by bz ca cf ch ci
  cl cn co cr cu cx cy cz de dk dm do dz ec ee eg es et fi fm fr gb gd ge gf gh gl gp gr gt gu gy hk
  hn hr ht hu id ie il in ir is it jm jo jp ke kh kn kp kr kw ky kz lb lc li lk ls lt lu lv ma mc md
  me mf mh mk mn mo mp mq mr mt mu mv mw mx my ng ni nl no np nz om pa pe pf pg ph pk pl pm pr pt pw
  py qa re ro rs ru rw sa se sg si sk sn sr sv sy tc td tg th tn tr tt tw tz ua ug us uy uz vc ve vi
  vn vu wf ws ye yt za zw
`

export const WIFI_COUNTRIES = COUNTRY_CODES.trim()
  .split(/\s+/)
  .map((code) => ({ code, name: countryName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'))

/** Reads the country from the node `system`. */
export const parseCountry = (system: unknown) => ({
  country: asString(child(child(system, 'wireless'), 'country-code')) ?? '',
})

// --- capabilities ------------------------------------------------------------

/** What the card can do, by the names in the configuration. */
const CAPABILITY_FLAGS = [
  'require-ht',
  'require-vht',
  'require-he',
  'ht 40mhz-incapable',
  'ht auto-powersave',
  'ht delayed-block-ack',
  'ht dsss-cck-40',
  'ht greenfield',
  'ht ldpc',
  'ht lsig-protection',
  'ht stbc tx',
  'vht antenna-pattern-fixed',
  'vht ldpc',
  'vht stbc tx',
  'vht tx-powersave',
  'vht vht-cf',
  'he antenna-pattern-fixed',
  'he beamform multi-user-beamformer',
  'he beamform single-user-beamformee',
  'he beamform single-user-beamformer',
] as const
const CAPABILITY_TEXTS = [
  'ht max-amsdu',
  'ht smps',
  'ht stbc rx',
  'vht antenna-count',
  'vht center-channel-freq freq-1',
  'vht center-channel-freq freq-2',
  'vht channel-set-width',
  'vht link-adaptation',
  'vht max-mpdu',
  'vht max-mpdu-exp',
  'vht stbc rx',
  'he bss-color',
  'he center-channel-freq freq-1',
  'he center-channel-freq freq-2',
  'he channel-set-width',
  'he coding-scheme',
] as const
const CAPABILITY_LISTS = ['ht channel-set-width', 'ht short-gi', 'vht beamform', 'vht short-gi'] as const

export type CapabilityFlag = (typeof CAPABILITY_FLAGS)[number]
export type CapabilityText = (typeof CAPABILITY_TEXTS)[number]
export type CapabilityList = (typeof CAPABILITY_LISTS)[number]
export type Capabilities = Record<CapabilityFlag, boolean> &
  Record<CapabilityText, string> &
  Record<CapabilityList, string[]>
export type Capability = keyof Capabilities

const CAPABILITIES: Capability[] = [...CAPABILITY_FLAGS, ...CAPABILITY_TEXTS, ...CAPABILITY_LISTS]

export const noCapabilities = Object.fromEntries([
  ...CAPABILITY_FLAGS.map((key) => [key, false]),
  ...CAPABILITY_TEXTS.map((key) => [key, '']),
  ...CAPABILITY_LISTS.map((key) => [key, []]),
]) as Capabilities

const CAPABILITY_PATHS = Object.fromEntries(
  CAPABILITIES.map((key) => [key, ['capabilities', ...key.split(' ')]]),
) as FieldPaths<Capabilities>

/** Whether any option of a generation is set, such as "vht" for Wi-Fi 5. */
export const hasCapability = (capabilities: Capabilities, generation: 'ht' | 'vht' | 'he') =>
  CAPABILITIES.some((key) => {
    const value = capabilities[key]
    return key.startsWith(`${generation} `) && (Array.isArray(value) ? value.length > 0 : !!value)
  })

const without = (capabilities: Capabilities, generation: 'vht' | 'he'): Capabilities => ({
  ...capabilities,
  ...Object.fromEntries(
    CAPABILITIES.filter((key) => key.startsWith(`${generation} `) || key === `require-${generation}`).map((key) => [
      key,
      noCapabilities[key],
    ]),
  ),
})

// --- band, channel and width ---------------------------------------------------

/** Band and generation as one choice. VyOS has the mode "ax" for all bands,
 * and tells them apart by the width of the channel. */
export const RADIOS = {
  ax2: { mode: 'ax', band: 2.4 },
  n: { mode: 'n', band: 2.4 },
  ax5: { mode: 'ax', band: 5 },
  ac: { mode: 'ac', band: 5 },
  ax6: { mode: 'ax', band: 6 },
  g: { mode: 'g', band: 2.4 },
  b: { mode: 'b', band: 2.4 },
  a: { mode: 'a', band: 5 },
}
export type Radio = keyof typeof RADIOS

/** In MHz. Empty for 20, and "custom" if the options fit none of them. */
export type Width = '' | '40' | '80' | '160' | 'custom'

const radioOf = (mode: string, heWidth: string): Radio | '' => {
  if (mode !== 'ax') return mode as Radio | ''
  return ['81', '83', '84'].includes(heWidth) ? 'ax2' : heWidth ? 'ax6' : 'ax5'
}

export const bandOf = (radio: Radio | '') => (radio ? RADIOS[radio].band : 2.4)

const isAutomatic = (channel: string) => ['', '0'].includes(channel.trim())

export function channelError(input: string, radio: Radio | ''): string | undefined {
  if (isAutomatic(input)) return
  const [from, to] = { 2.4: [1, 14], 5: [34, 177], 6: [1, 233] }[bandOf(radio)]!
  return numberError(input, from, to) && `The band with ${bandOf(radio)} GHz has the channels ${from} to ${to}.`
}

/** The widths that VyOS can set up for a channel, besides 20 MHz. */
export function widthsFor(radio: Radio | '', input: string): Width[] {
  const channel = Number(input)
  if (radio === 'n' || radio === 'ax2') return ['40']
  if (radio === 'ax6') return isAutomatic(input) ? [] : ['40', '80', '160']
  if (radio !== 'ac' && radio !== 'ax5') return []
  if (channel >= 165) return []
  if (radio === 'ax5') return ['40']
  return (channel >= 36 && channel <= 64) || (channel >= 100 && channel <= 128) ? ['40', '80', '160'] : ['40', '80']
}

/** The number of the channel in the middle of a wide one. `start` is the first
 * channel of its part of the band. */
function centerOf(channel: number, width: number, start: number): string {
  const span = width / 5
  return String(start + span * Math.floor((channel - start) / span) + span / 2 - 2)
}

/** The options that make the channel this wide. VyOS needs several that have to
 * fit each other, or the network doesn't start. */
export function withWidth(capabilities: Capabilities, radio: Radio | '', input: string, width: Width): Capabilities {
  const channel = Number(input)
  const start = channel >= 149 ? 149 : 36
  // The second half of a wide channel is above or below the first.
  const isLower = isAutomatic(input) || (bandOf(radio) === 5 ? ((channel - start) / 4) % 2 === 0 : channel <= 7)
  const isWide = width !== ''
  const he = {
    ax2: isWide ? (isLower ? '83' : '84') : '81',
    ax6: { '': '131', 40: '132', 80: '133', 160: '134', custom: '' }[width],
  }
  return {
    ...capabilities,
    'ht channel-set-width': isWide && radio !== 'ax6' ? [isLower ? 'ht40+' : 'ht40-'] : [],
    'vht channel-set-width': radio === 'ac' ? ({ 80: '1', 160: '2' }[Number(width)] ?? '') : '',
    'vht center-channel-freq freq-1':
      radio === 'ac' && Number(width) >= 80 && !isAutomatic(input) ? centerOf(channel, Number(width), start) : '',
    'vht center-channel-freq freq-2': '',
    ...((radio === 'ax2' || radio === 'ax6') && { 'he channel-set-width': he[radio] }),
    'he center-channel-freq freq-1': radio === 'ax6' && isWide ? centerOf(channel, Number(width), 1) : '',
    'he center-channel-freq freq-2': '',
  }
}

const isSame = (a: Capabilities, b: Capabilities) => CAPABILITIES.every((key) => String(a[key]) === String(b[key]))

function widthOf(capabilities: Capabilities, radio: Radio | '', channel: string): Width {
  const widths: Width[] = ['', ...widthsFor(radio, channel)]
  return widths.find((width) => isSame(withWidth(capabilities, radio, channel, width), capabilities)) ?? 'custom'
}

// --- form --------------------------------------------------------------------

/** Empty for a network without a password. */
export type Protection = '' | 'wpa' | 'wpa+wpa2' | 'wpa2' | 'wpa3' | 'wep'

export interface RadiusServer {
  address: string
  port: string
  key: Secret
  accounting: boolean
  disabled: boolean
  isSet: { key: boolean }
}

interface WirelessFields {
  /** Empty for the default, monitor. */
  type: string
  card: string
  ssid: string
  bssid: string
  channel: string
  hidden: boolean
  isolated: boolean
  maxStations: string
  dropWeak: boolean
  stationary: boolean
  lessPower: string
  frameProtection: string
  beaconProtection: boolean
  clientThreads: boolean
  /** Whether everyone is allowed but those in `denied` ("accept"), or nobody
   * but those in `accepted` ("deny"). */
  access: string
  accepted: string[]
  denied: string[]
}

interface WpaFields {
  username: string
  ciphers: string[]
  groupCipher: string
  groupMgmtCipher: string
}

export interface WirelessValues extends InterfaceOptions, WirelessFields, WpaFields {
  radio: Radio | ''
  width: Width
  capabilities: Capabilities
  protection: Protection
  password: Secret
  radiusSource: string
  radiusServers: RadiusServer[]
  /** Replaces all keys that there are. */
  wepKey: Secret
  isSet: { ht: boolean; password: boolean; wepKeys: number }
}

const PATHS: FieldPaths<WirelessFields> = {
  type: ['type'],
  card: ['physical-device'],
  ssid: ['ssid'],
  bssid: ['bssid'],
  channel: ['channel'],
  hidden: ['disable-broadcast-ssid'],
  isolated: ['isolate-stations'],
  maxStations: ['max-stations'],
  dropWeak: ['expunge-failing-stations'],
  stationary: ['stationary-ap'],
  lessPower: ['reduce-transmit-power'],
  frameProtection: ['mgmt-frame-protection'],
  beaconProtection: ['enable-bf-protection'],
  clientThreads: ['per-client-thread'],
  access: ['security', 'station-address', 'mode'],
  accepted: ['security', 'station-address', 'accept', 'mac'],
  denied: ['security', 'station-address', 'deny', 'mac'],
}
const WPA_PATHS: FieldPaths<WpaFields> = {
  username: ['username'],
  ciphers: ['cipher'],
  groupCipher: ['group-cipher'],
  groupMgmtCipher: ['group-mgmt-cipher'],
}
const RADIUS_SERVER = {
  id: 'address' as const,
  blank: { port: '', key: undefined, accounting: false, disabled: false, isSet: { key: false } },
  fields: { port: ['port'], key: ['key'], accounting: ['accounting'], disabled: ['disable'] },
}
export const blankRadiusServer: RadiusServer = { address: '', ...RADIUS_SERVER.blank }

const noFields: WirelessFields = {
  type: '',
  card: '',
  ssid: '',
  bssid: '',
  channel: '',
  hidden: false,
  isolated: false,
  maxStations: '',
  dropWeak: false,
  stationary: false,
  lessPower: '',
  frameProtection: '',
  beaconProtection: false,
  clientThreads: false,
  access: '',
  accepted: [],
  denied: [],
}
const noWpa: WpaFields = { username: '', ciphers: [], groupCipher: '', groupMgmtCipher: '' }
const nothing: WirelessValues = {
  ...blankInterfaceOptions,
  ...noFields,
  ...noWpa,
  radio: '',
  width: '',
  capabilities: noCapabilities,
  protection: '',
  password: undefined,
  radiusSource: '',
  radiusServers: [],
  wepKey: undefined,
  isSet: { ht: false, password: false, wepKeys: 0 },
}

/** What suits most people. The defaults of VyOS are a card that only listens,
 * and the Wi-Fi of 2003. */
const newNetwork: WirelessValues = { ...nothing, type: 'access-point', radio: 'n', protection: 'wpa2' }

function parseWireless(node: unknown): WirelessValues {
  const security = child(node, 'security')
  const [wpa, wep] = [child(security, 'wpa'), child(security, 'wep')]
  const servers = child(child(wpa, 'radius'), 'server')
  const fields = readFields<WirelessFields>(node, noFields, PATHS)
  const capabilities = readFields(node, noCapabilities, CAPABILITY_PATHS)
  const radio = radioOf(asString(child(node, 'mode')) ?? '', capabilities['he channel-set-width'])
  return {
    ...nothing,
    ...parseInterfaceOptions(node),
    ...fields,
    ...readFields<WpaFields>(wpa, noWpa, WPA_PATHS),
    radio,
    capabilities,
    width: widthOf(capabilities, radio, fields.channel),
    protection:
      wep !== undefined ? 'wep' : wpa === undefined ? '' : ((asString(child(wpa, 'mode')) ?? 'wpa+wpa2') as Protection),
    radiusSource: asString(child(child(wpa, 'radius'), 'source-address')) ?? '',
    radiusServers: readEntries<RadiusServer, 'address'>(servers, RADIUS_SERVER).map((server) => ({
      ...server,
      isSet: { key: child(child(servers, server.address), 'key') !== undefined },
    })),
    isSet: {
      ht: child(child(node, 'capabilities'), 'ht') !== undefined,
      password: PASSWORD_LEAVES.some((leaf) => child(wpa, leaf) !== undefined),
      wepKeys: asArray(child(wep, 'key')).length,
    },
  }
}

export const isAccessPoint = ({ type }: Pick<WirelessValues, 'type'>) => type === 'access-point'
export const isWpa = (protection: Protection) => protection.startsWith('wpa')

/** What VyOS calls the Wi-Fi password: another name in versions before 2026.11. */
export type PasswordLeaf = 'password' | 'passphrase'
const PASSWORD_LEAVES: PasswordLeaf[] = ['password', 'passphrase']

/** From the options of the router. Without them, from `interfaces`, which is the
 * configuration on the router, or else from its version. */
export function passwordLeaf(
  interfaces: unknown,
  version = '',
  has: (path: string[]) => boolean = () => true,
): PasswordLeaf {
  const existing = PASSWORD_LEAVES.filter((leaf) => has(wirelessPath('*', 'security', 'wpa', leaf)))
  if (existing.length === 1) return existing[0]
  const used = childEntries(interfaces, 'wireless').map(([, node]) => child(child(node, 'security'), 'wpa'))
  const known = PASSWORD_LEAVES.find((leaf) => used.some((wpa) => child(wpa, leaf) !== undefined))
  return known ?? (version && !isSince(version, 2026, 11) ? 'passphrase' : 'password')
}

export const wirelessFormat = (leaf: PasswordLeaf): InterfaceFormat<WirelessValues> => ({
  blank: newNetwork,
  parse: parseWireless,
  toOps(path, before, after) {
    const old = before ?? nothing
    const capabilities =
      after.width === 'custom'
        ? after.capabilities
        : withWidth(after.capabilities, after.radio, after.channel, after.width)
    const mode = ({ radio }: WirelessValues) => ({ mode: radio && RADIOS[radio].mode })
    // VyOS rejects the options for Wi-Fi 5 without this node, and crashes with
    // WPA3 if there are no capabilities at all.
    const needsHt =
      hasCapability(capabilities, 'vht') ||
      (isAccessPoint(after) && after.protection === 'wpa3' && isSame(capabilities, noCapabilities))
    return withNode(path, before, [
      ...fieldOps<WirelessFields>(path, old, after, PATHS),
      ...fieldOps(path, mode(old), mode(after), { mode: ['mode'] }),
      ...(needsHt && !old.isSet.ht && !hasCapability(capabilities, 'ht')
        ? [{ op: 'set', path: [...path, 'capabilities', 'ht'] } satisfies ConfigOp]
        : []),
      ...fieldOps<Capabilities>(path, old.capabilities, capabilities, CAPABILITY_PATHS, [
        ['capabilities', 'vht'],
        ['capabilities', 'he'],
      ]),
      ...wpaOps([...path, 'security', 'wpa'], old, after, leaf),
      ...wepOps([...path, 'security', 'wep'], old, after),
      ...interfaceOptionOps(path, old, after),
    ])
  },
})

function wpaOps(path: string[], before: WirelessValues, after: WirelessValues, leaf: PasswordLeaf): ConfigOp[] {
  // VyOS rejects an empty `wpa`.
  if (!isWpa(after.protection)) return isWpa(before.protection) ? [{ op: 'delete', path }] : []
  const radius = [...path, 'radius']
  const hasRadius = ({ radiusSource, radiusServers }: WirelessValues) => !!radiusSource.trim() || radiusServers.length > 0
  return [
    ...fieldOps(path, { mode: before.protection }, { mode: after.protection }, { mode: ['mode'] }),
    ...fieldOps(path, { password: before.password }, { password: after.password }, { password: [leaf] }),
    ...fieldOps<WpaFields>(path, before, after, WPA_PATHS),
    // An empty `radius` counts as a password for VyOS.
    ...(hasRadius(before) && !hasRadius(after)
      ? [{ op: 'delete', path: radius } satisfies ConfigOp]
      : [
          ...fieldOps(radius, { source: before.radiusSource }, { source: after.radiusSource }, { source: ['source-address'] }),
          ...entryOps<RadiusServer, 'address'>({
            path: [...radius, 'server'],
            before: before.radiusServers,
            after: after.radiusServers,
            ...RADIUS_SERVER,
          }),
        ]),
  ]
}

function wepOps(path: string[], before: WirelessValues, after: WirelessValues): ConfigOp[] {
  if (after.protection !== 'wep') return before.protection === 'wep' ? [{ op: 'delete', path }] : []
  if (!after.wepKey) return []
  const key = [...path, 'key']
  return [
    ...(before.isSet.wepKeys > 0 ? [{ op: 'delete', path: key } satisfies ConfigOp] : []),
    { op: 'set', path: key, value: after.wepKey.trim() },
  ]
}

/** Another band or generation drops the options that only the old one has. */
export function withRadio(values: WirelessValues, radio: Radio | ''): Partial<WirelessValues> {
  const isSameBand = bandOf(radio) === bandOf(values.radio)
  const channel = isSameBand ? values.channel : ''
  let { capabilities } = values
  if (radio !== 'ac') capabilities = without(capabilities, 'vht')
  if (radio !== 'ax2' && radio !== 'ax6') capabilities = without(capabilities, 'he')
  return {
    radio,
    channel,
    width: '',
    capabilities: withWidth(capabilities, radio, channel, ''),
    ...(radio === 'ax6' && withProtection(values, 'wpa3')),
  }
}

/** WPA3 needs protected management frames, and devices that only know WPA2 can
 * have a problem with them. */
export function withProtection({ frameProtection }: WirelessValues, protection: Protection): Partial<WirelessValues> {
  if (protection === 'wpa3') return { protection, frameProtection: 'required' }
  return { protection, frameProtection: frameProtection === 'required' ? '' : frameProtection }
}

// --- checks --------------------------------------------------------------------

type Errors = Partial<Record<keyof WirelessValues, string>>

/** What VyOS rejects, and what it accepts although the network then doesn't
 * start. */
export function wirelessErrors(values: WirelessValues): Errors {
  const { type, ssid, radio, channel, width, protection, password, username, frameProtection, wepKey } = values
  const isAp = isAccessPoint(values)
  const errors: Errors = {
    channel: isAp ? channelError(channel, radio) : undefined,
    maxStations: numberError(values.maxStations, 1, 2007),
    lessPower: numberError(values.lessPower, 0, 255),
    // VyOS counts bytes, so an umlaut counts twice.
    ssid: new TextEncoder().encode(ssid.trim()).length > 32 ? 'Too long, at most 32 characters.' : undefined,
  }
  if (isAp && !errors.channel && !['', 'custom', ...widthsFor(radio, channel)].includes(width)) {
    errors.width = 'Not possible with this channel.'
  }
  if (isAp && radio === 'ax6') {
    if (protection !== 'wpa3') errors.protection = 'The band with 6 GHz only works with WPA3.'
    if (frameProtection !== 'required') errors.frameProtection = 'The band with 6 GHz needs "Required".'
  }
  if (type === 'station' && !isWpa(protection)) errors.protection = 'VyOS can only join networks with WPA.'
  if (isWpa(protection)) {
    if (type !== 'station' && username.trim()) errors.username = 'Only a client signs in with a user name.'
    if (password && !/^[ -~]+$/.test(password)) errors.password = 'Use only characters without accents.'
    else if (password && !username.trim() && (password.length < 8 || password.length > 63)) {
      errors.password = 'Enter 8 to 63 characters.'
    }
  }
  if (protection === 'wep' && wepKey && !/^([\da-f]{10}|[\da-f]{26}|[\da-f]{32})$/i.test(wepKey.trim())) {
    errors.wepKey = 'Enter 10, 26 or 32 hexadecimal digits.'
  }
  return errors
}

export function wirelessMissing({ type, ssid, protection, password, wepKey, isSet, radiusServers }: WirelessValues): Errors {
  const hasPassword = !!password || (isSet.password && password !== null)
  return {
    ssid: type && type !== 'monitor' && !ssid.trim() ? 'Enter the name of the network.' : undefined,
    password: isWpa(protection) && !hasPassword && radiusServers.length === 0 ? 'Enter a password.' : undefined,
    wepKey: protection === 'wep' && !wepKey && isSet.wepKeys === 0 ? 'Enter a key.' : undefined,
  }
}

export function capabilityError(key: CapabilityText, capabilities: Capabilities): string | undefined {
  const value = capabilities[key]
  const limits: Partial<Record<CapabilityText, [number, number]>> = {
    'vht antenna-count': [1, 8],
    'vht center-channel-freq freq-1': [34, 177],
    'vht center-channel-freq freq-2': [34, 177],
    'vht max-mpdu-exp': [0, 7],
    'he bss-color': [1, 63],
    'he center-channel-freq freq-1': [1, 233],
    'he center-channel-freq freq-2': [1, 233],
  }
  if (key === 'vht antenna-count' && value.trim() === '1' && capabilities['vht beamform'].length > 0) {
    return 'Beamforming needs more than one.'
  }
  if (key === 'he channel-set-width' && !value && hasCapability(capabilities, 'he')) return 'Choose a width.'
  return limits[key] && numberError(value, ...limits[key])
}

type Named = Queued<WirelessValues & { name: string }>

/** VyOS uses the first card without one. */
export const cardOf = ({ card }: Pick<WirelessValues, 'card'>) => card.trim() || 'phy0'

/** What keeps VyOS from accepting the networks, if no single form can know it. */
export function wirelessProblems(networks: Named[], country: string): string[] {
  const stations = networks.filter(({ type }) => type === 'station')
  // VyOS only checks what changes, and only finds others that name their card.
  const isRejected = (station: Named, other: Named) =>
    station.queued && other.card.trim() && cardOf(other) === cardOf(station)
  return [
    ...(!country && networks.some(isAccessPoint) ? ['Choose the country below. VyOS needs it for an access point.'] : []),
    ...stations.flatMap((station, i) => {
      const other = stations.slice(0, i).find((other) => isRejected(station, other) || isRejected(other, station))
      return other
        ? [`${other.name} and ${station.name} are both clients on the card ${cardOf(station)}. A card can only be one.`]
        : []
    }),
  ]
}

/** Why a network that VyOS accepts doesn't work. */
export function wirelessWarning(network: Named, networks: Named[], interfaces: unknown): string | undefined {
  const { name, type, disabled, protection, radiusServers, radiusSource, isSet, password } = network
  if (disabled) return
  const warnings: string[] = []
  if (isAccessPoint(network)) {
    const hasPassword = !!password || (isSet.password && password !== null)
    if (isWpa(protection) && !hasPassword && (radiusServers.length > 0 || radiusSource)) warnings.push(RADIUS_PROBLEM)
    const other = networks.find(
      (other) =>
        other.name !== name &&
        !other.disabled &&
        isAccessPoint(other) &&
        cardOf(other) === cardOf(network) &&
        (bandOf(other.radio) !== bandOf(network.radio) || (Number(other.channel) || 0) !== (Number(network.channel) || 0)),
    )
    if (other) {
      warnings.push(
        `${other.name} uses the same card with another channel. Most cards only have one at a time, so only one of the two starts.`,
      )
    }
  }
  if (type === 'station') {
    const other = networks.find(
      (other) => other.name !== name && !other.disabled && other.type === 'station' && cardOf(other) === cardOf(network),
    )
    if (other) warnings.push(`${other.name} is a client on the same card. A card can only be one.`)
  }
  const bridge = bridgeOf(name, interfaces)
  if (type === 'station' && bridge) {
    warnings.push(`A client of another Wi-Fi can't be in a bridge, so ${bridge} doesn't get it.`)
  }
  return warnings.join(' ') || undefined
}

export const RADIUS_PROBLEM =
  "Current versions of VyOS can't sign in devices with RADIUS: they write the settings without the address of the server, and the network doesn't start. Use a password instead."

/** The bridge that has the interface as a member. */
export const bridgeOf = (name: string, interfaces: unknown): string | undefined =>
  childEntries(interfaces, 'bridge').find(([, bridge]) =>
    entriesOf(child(child(bridge, 'member'), 'interface')).some(([member]) => member === name),
  )?.[0]
