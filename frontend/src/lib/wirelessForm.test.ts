import { describe, expect, it } from 'vitest'
import {
  capabilityError,
  channelError,
  noCapabilities,
  passwordLeaf,
  widthsFor,
  WIFI_COUNTRIES,
  wirelessErrors,
  wirelessFormat,
  wirelessMissing,
  wirelessPath,
  wirelessProblems,
  wirelessWarning,
  withProtection,
  withRadio,
  type WirelessValues,
} from './wirelessForm'

const PATH = wirelessPath('wlan0')
const { blank, parse, toOps } = wirelessFormat('password')
const MASK = '••••••••'

/** What is queued, without the path of the interface. */
const opsOf = (before: WirelessValues | undefined, after: WirelessValues) =>
  toOps(PATH, before, after).map(({ op, path, value }) => [op, path.slice(PATH.length).join(' '), value].filter(Boolean).join(' '))

const NODE = {
  type: 'access-point',
  'physical-device': 'phy1',
  ssid: 'Home',
  mode: 'ac',
  channel: '40',
  address: '192.0.2.1/24',
  'disable-broadcast-ssid': {},
  'isolate-stations': {},
  'max-stations': '20',
  'expunge-failing-stations': {},
  'stationary-ap': {},
  'reduce-transmit-power': '3',
  'mgmt-frame-protection': 'optional',
  'enable-bf-protection': {},
  'per-client-thread': {},
  bssid: '02:00:00:00:00:01',
  security: {
    wpa: {
      mode: 'wpa2',
      password: MASK,
      cipher: ['CCMP', 'GCMP'],
      'group-cipher': 'CCMP',
      'group-mgmt-cipher': 'BIP-GMAC-256',
      username: 'bob',
      radius: { 'source-address': '192.0.2.1', server: { '192.0.2.9': { key: MASK, port: '1645', accounting: {}, disable: {} } } },
    },
    'station-address': { mode: 'deny', accept: { mac: '02:00:00:00:00:02' }, deny: { mac: ['02:00:00:00:00:03'] } },
  },
  capabilities: {
    'require-ht': {},
    'require-vht': {},
    'require-he': {},
    ht: {
      '40mhz-incapable': {},
      'auto-powersave': {},
      'channel-set-width': 'ht40-',
      'delayed-block-ack': {},
      'dsss-cck-40': {},
      greenfield: {},
      ldpc: {},
      'lsig-protection': {},
      'max-amsdu': '7935',
      'short-gi': ['20', '40'],
      smps: 'static',
      stbc: { rx: '12', tx: {} },
    },
    vht: {
      'antenna-count': '3',
      'antenna-pattern-fixed': {},
      beamform: ['single-user-beamformer'],
      'center-channel-freq': { 'freq-1': '42' },
      'channel-set-width': '1',
      ldpc: {},
      'link-adaptation': 'both',
      'max-mpdu': '11454',
      'max-mpdu-exp': '7',
      'short-gi': '80',
      stbc: { rx: '1', tx: {} },
      'tx-powersave': {},
      'vht-cf': {},
    },
    he: {
      'antenna-pattern-fixed': {},
      beamform: { 'multi-user-beamformer': {}, 'single-user-beamformee': {}, 'single-user-beamformer': {} },
      'bss-color': '5',
      'channel-set-width': '133',
      'coding-scheme': '1',
    },
  },
}

const wifi = (changed: Partial<WirelessValues>): WirelessValues => ({ ...blank, ssid: 'Home', password: 'long enough', ...changed })

describe('wirelessFormat', () => {
  it('reads every option, but no secret', () => {
    const values = parse(NODE)
    expect(values).toMatchObject({
      type: 'access-point',
      card: 'phy1',
      ssid: 'Home',
      radio: 'ac',
      width: '80',
      channel: '40',
      protection: 'wpa2',
      password: undefined,
      access: 'deny',
      accepted: ['02:00:00:00:00:02'],
      denied: ['02:00:00:00:00:03'],
      radiusServers: [{ address: '192.0.2.9', port: '1645', key: undefined, accounting: true, disabled: true, isSet: { key: true } }],
      isSet: { ht: true, password: true, wepKeys: 0 },
    })
    // Two of 40 are for another width.
    const unset = Object.entries(values.capabilities).filter(([, value]) => value === false || String(value) === '')
    expect(unset.map(([key]) => key)).toEqual([
      'vht center-channel-freq freq-2',
      'he center-channel-freq freq-1',
      'he center-channel-freq freq-2',
    ])
    expect(JSON.stringify(values)).not.toContain(MASK)
  })

  it('queues nothing for a network that stays the same, and only what was changed', () => {
    const values = parse(NODE)
    expect(opsOf(values, values)).toEqual([])
    expect(opsOf(values, { ...values, ssid: 'Garden' })).toEqual(['set ssid Garden'])
    const custom = parse({ ...NODE, capabilities: { ...NODE.capabilities, ht: { 'channel-set-width': ['ht20', 'ht40+'] } } })
    expect(custom.width).toBe('custom')
    expect(opsOf(custom, { ...custom, hidden: false })).toEqual(['delete disable-broadcast-ssid'])
  })

  it('makes a new network that works, with the name of the password in each version', () => {
    expect(opsOf(undefined, wifi({}))).toEqual([
      'set type access-point',
      'set ssid Home',
      'set mode n',
      'set security wpa mode wpa2',
      'set security wpa password long enough',
    ])
    const old = wirelessFormat('passphrase').toOps(PATH, undefined, wifi({}))
    expect(old.at(-1)).toEqual({ op: 'set', path: [...PATH, 'security', 'wpa', 'passphrase'], value: 'long enough' })
  })

  it('adds the node that VyOS needs for WPA3, once', () => {
    const wpa3 = wifi(withProtection(blank, 'wpa3'))
    expect(opsOf(undefined, wpa3)).toContain('set capabilities ht')
    expect(opsOf(undefined, wpa3)).toContain('set mgmt-frame-protection required')
    const committed = parse({ type: 'access-point', security: { wpa: { password: MASK } }, capabilities: { ht: {} } })
    expect(opsOf(committed, { ...committed, protection: 'wpa3' })).toEqual(['set security wpa mode wpa3'])
    const security = { wpa: { mode: 'wpa3', password: MASK } }
    for (const capabilities of [{ he: { 'channel-set-width': '131' } }, { 'require-he': {} }]) {
      const six = parse({ type: 'access-point', mode: 'ax', security, capabilities })
      expect(opsOf(six, six)).toEqual([])
    }
  })

  it('removes the protection with everything below it', () => {
    const values = parse(NODE)
    expect(opsOf(values, { ...values, protection: '' })).toEqual(['delete security wpa'])
    const wep = parse({ security: { wep: { key: [MASK, MASK] } } })
    expect(wep).toMatchObject({ protection: 'wep', isSet: { wepKeys: 2 } })
    expect(opsOf(wep, wep)).toEqual([])
    expect(opsOf(wep, { ...wep, wepKey: '0123456789' })).toEqual(['delete security wep key', 'set security wep key 0123456789'])
    expect(opsOf(wep, { ...wep, protection: 'wpa2', password: 'long enough' })).toEqual([
      'set security wpa mode wpa2',
      'set security wpa password long enough',
      'delete security wep',
    ])
  })

  it('knows the default protection of VyOS without queueing it', () => {
    const values = parse({ security: { wpa: { password: MASK } } })
    expect(values.protection).toBe('wpa+wpa2')
    expect(opsOf(values, values)).toEqual([])
  })

  it('leaves no empty radius, vht or he', () => {
    const values = parse(NODE)
    expect(opsOf(values, { ...values, radiusServers: [], radiusSource: '' })).toEqual(['delete security wpa radius'])
    const ops = opsOf(values, { ...values, ...withRadio(values, 'ax5') })
    expect(ops).toEqual(expect.arrayContaining(['set mode ax', 'delete capabilities vht', 'delete capabilities he']))
    expect(ops.filter((op) => op.includes('vht')).sort()).toEqual(['delete capabilities require-vht', 'delete capabilities vht'])
  })
})

describe('channels', () => {
  // Each was tried with virtual cards on a router.
  it.each([
    ['n', '6', '40', ['ht ht40+']],
    ['n', '11', '40', ['ht ht40-']],
    ['ac', '36', '40', ['ht ht40+']],
    ['ac', '40', '80', ['ht ht40-', 'vht 1', 'center 42']],
    ['ac', '161', '80', ['ht ht40-', 'vht 1', 'center 155']],
    ['ac', '36', '160', ['ht ht40+', 'vht 2', 'center 50']],
    ['ac', '100', '160', ['ht ht40+', 'vht 2', 'center 114']],
    ['ac', '', '80', ['ht ht40+', 'vht 1']],
    ['ax2', '1', '', ['he 81']],
    ['ax2', '1', '40', ['ht ht40+', 'he 83']],
    ['ax2', '9', '40', ['ht ht40-', 'he 84']],
    ['ax5', '36', '40', ['ht ht40+']],
    ['ax6', '1', '', ['he 131']],
    ['ax6', '1', '40', ['he 132', 'center 3']],
    ['ax6', '37', '80', ['he 133', 'center 39']],
    ['ax6', '1', '160', ['he 134', 'center 15']],
  ] as const)('makes channel %s %s with %s MHz', (radio, channel, width, expected) => {
    const values = wifi({ ...withRadio(blank, radio), channel, width })
    const ops = opsOf(undefined, values)
      .filter((op) => op.startsWith('set capabilities'))
      .map((op) => op.replace(/set capabilities (\w+) /, '$1 ').replace(/\w+ center-channel-freq freq-1/, 'center').replace('channel-set-width ', ''))
      .filter((op) => op !== 'set capabilities ht')
    expect(ops.sort()).toEqual([...expected].sort())
  })

  it('offers only what fits', () => {
    expect(widthsFor('ac', '149')).toEqual(['40', '80'])
    expect(widthsFor('ac', '165')).toEqual([])
    expect(widthsFor('g', '1')).toEqual([])
    expect(channelError('36', 'n')).toMatch('1 to 14')
    expect(channelError('6', 'ac')).toMatch('34 to 177')
    expect(channelError('0', 'ac')).toBeUndefined()
    expect(wirelessErrors(wifi({ radio: 'ac', channel: '149', width: '160' })).width).toBeDefined()
  })

  it('starts over in another band, and picks what 6 GHz needs', () => {
    const values = wifi({ channel: '6' })
    expect(withRadio(values, 'ax2')).toMatchObject({ channel: '6', capabilities: { 'he channel-set-width': '81' } })
    expect(withRadio(values, 'ac')).toMatchObject({ channel: '' })
    const six = { ...values, ...withRadio(values, 'ax6') }
    expect(six).toMatchObject({ protection: 'wpa3', frameProtection: 'required' })
    expect(wirelessErrors(six)).not.toHaveProperty('protection')
    expect(wirelessErrors({ ...six, protection: 'wpa2', frameProtection: '' })).toMatchObject({
      protection: expect.any(String),
      frameProtection: expect.any(String),
    })
  })
})

it('checks what VyOS rejects', () => {
  expect(wirelessErrors(wifi({ password: 'short' })).password).toBe('Enter 8 to 63 characters.')
  expect(wirelessErrors(wifi({ type: 'station', username: 'bob', password: 'abc' })).password).toBeUndefined()
  expect(wirelessErrors(wifi({ username: 'bob' })).username).toBeDefined()
  expect(wirelessErrors(wifi({ type: 'station', protection: '' })).protection).toBeDefined()
  expect(wirelessErrors(wifi({ ssid: 'ä'.repeat(17) })).ssid).toBeDefined()
  expect(wirelessErrors(wifi({ protection: 'wep', wepKey: '123' })).wepKey).toBeDefined()
  expect(wirelessMissing(blank)).toMatchObject({ ssid: expect.any(String), password: expect.any(String) })
  expect(wirelessMissing({ ...blank, type: '', protection: '' })).toEqual({})
  const beam = { ...noCapabilities, 'vht antenna-count': '1', 'vht beamform': ['single-user-beamformer'] }
  expect(capabilityError('vht antenna-count', beam)).toBeDefined()
  expect(capabilityError('he bss-color', { ...noCapabilities, 'he bss-color': '64' })).toBeDefined()
})

it('finds what no single form can know', () => {
  const [one, two] = [
    { ...wifi({}), name: 'wlan0' },
    { ...wifi({ channel: '6' }), name: 'wlan1' },
  ]
  expect(wirelessProblems([one], '')).toHaveLength(1)
  expect(wirelessProblems([one, two], 'de')).toEqual([])
  const stations = [one, two].map((network) => ({ ...network, type: 'station' }))
  expect(wirelessWarning(stations[0], stations, {})).toMatch('wlan1 is a client on the same card')
  expect(wirelessWarning(stations[0], [stations[0], { ...stations[1], card: 'phy1' }], {})).toBeUndefined()
  expect(wirelessWarning(stations[0], [stations[0], { ...stations[1], disabled: true }], {})).toBeUndefined()

  expect(wirelessWarning(one, [one, two], {})).toMatch('another channel')
  expect(wirelessWarning(one, [one, { ...two, card: 'phy1' }], {})).toBeUndefined()
  expect(wirelessWarning(stations[0], stations, { bridge: { br0: { member: { interface: { wlan0: {} } } } } })).toMatch('br0')
  const radius = { ...one, password: undefined, radiusSource: '192.0.2.1' }
  expect(wirelessWarning(radius, [radius], {})).toMatch('RADIUS')
})

// VyOS checks the changed ones, and only finds others that name their card.
it.each([
  ['no card', { queued: 'new' }, { queued: 'new' }, false],
  ['the same card', { card: 'phy1' }, { card: 'phy1', queued: 'new' }, true],
  ['different cards', { card: 'phy0' }, { card: 'phy1', queued: 'new' }, false],
  ['no card for the new one', { card: 'phy0' }, { queued: 'new' }, true],
  ['a card only for the new one', {}, { card: 'phy0', queued: 'new' }, false],
  ['a card for one of two new ones', { queued: 'new' }, { card: 'phy0', queued: 'new' }, true],
] as const)('knows when VyOS rejects two clients with %s', (_, first, second, isRejected) => {
  const client = wifi({ type: 'station' })
  expect(wirelessProblems([{ ...client, ...first, name: 'wlan0' }, { ...client, ...second, name: 'wlan1' }], '')).toEqual(
    isRejected ? [expect.stringMatching(/^wlan0 and wlan1 are both clients on the card phy/)] : [],
  )
})

it('knows the name of the password from the router, or from its version', () => {
  const used = (leaf: string) => ({ wireless: { wlan0: {}, wlan1: { security: { wpa: { [leaf]: MASK } } } } })
  expect(passwordLeaf(used('passphrase'), '2026.12.24-0014-rolling')).toBe('passphrase')
  expect(passwordLeaf(used('password'), '2025.11')).toBe('password')
  expect(passwordLeaf({}, '2025.11')).toBe('passphrase')
  expect(passwordLeaf({}, '2026.03')).toBe('passphrase')
  expect(passwordLeaf({}, '2026.11')).toBe('password')
  expect(passwordLeaf({}, '2026.12.24-0014-rolling')).toBe('password')
  expect(passwordLeaf({}, undefined)).toBe('password')
})

it('takes the name of the password that the router has', () => {
  const only = (leaf: string) => (path: string[]) => path.at(-1) === leaf
  expect(passwordLeaf({}, '2026.12.24-0014-rolling', only('passphrase'))).toBe('passphrase')
  expect(passwordLeaf({}, '2025.11', only('password'))).toBe('password')
})

it('has the countries of VyOS by name', () => {
  expect(WIFI_COUNTRIES).toHaveLength(173)
  expect(WIFI_COUNTRIES[0].name).toBe('Afghanistan')
})
