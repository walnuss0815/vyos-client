import { expect, it } from 'vitest'
import { blankEapol, eapolCertificateError, eapolOps, parseEapol } from './eapol'
import { ethernetFormat } from './ethernetForm'
import { bondFormat, type InterfaceFormat } from './interfaceConfigForm'
import type { InterfaceOptions } from './interfaceOptions'
import { sstpcFormat } from './sstpcForm'
import { wwanFormat } from './wwanForm'

const MASK = '••••••••'

function opsOf<V extends InterfaceOptions>({ toOps }: InterfaceFormat<V>, before: V | undefined, after: V) {
  return toOps([], before, after).map(({ op, path, value }) => [op, ...path, value].filter(Boolean).join(' '))
}

it('reads and changes an SSTP connection', () => {
  const values = sstpcFormat.parse({
    server: 'vpn.example.com',
    port: '8443',
    ssl: { 'ca-certificate': 'office' },
    authentication: { username: 'me', password: MASK },
    'no-peer-dns': {},
    'no-default-route': {},
    'default-route-distance': '20',
    vrf: 'red',
    mtu: '1400',
  })
  expect(values).toMatchObject({
    server: 'vpn.example.com',
    port: '8443',
    ca: 'office',
    username: 'me',
    password: undefined,
    noPeerDns: true,
    noDefaultRoute: true,
    routeDistance: '20',
    vrf: 'red',
    mtu: '1400',
    isSet: { password: true },
  })
  expect(opsOf(sstpcFormat, values, values)).toEqual([])
  expect(opsOf(sstpcFormat, values, { ...values, port: '', password: 'new' })).toEqual([
    'delete port',
    'set authentication password new',
  ])
  expect(opsOf(sstpcFormat, values, { ...values, username: '', password: null })).toEqual(['delete authentication'])
})

it('starts a mobile connection with DHCP', () => {
  const { blank, parse } = wwanFormat
  expect(opsOf(wwanFormat, undefined, { ...blank, apn: 'internet' })).toEqual(['set address dhcp', 'set apn internet'])
  const values = parse({ apn: 'internet', authentication: { username: 'me', password: MASK }, 'connect-on-demand': {} })
  expect(values).toMatchObject({ addresses: [], apn: 'internet', onDemand: true, isSet: { password: true } })
  expect(opsOf(wwanFormat, values, { ...values, username: '', password: null, onDemand: false })).toEqual([
    'delete connect-on-demand',
    'delete authentication',
  ])
})

it('signs in ports and bonds with 802.1X, and leaves no empty node', () => {
  const node = { eapol: { certificate: 'router', 'ca-certificate': 'office' } }
  const eapol = parseEapol(node)
  expect(eapol).toEqual({ certificate: 'router', cas: ['office'], passphrase: undefined, isSet: { passphrase: false } })
  for (const format of [ethernetFormat, bondFormat] as unknown as InterfaceFormat<InterfaceOptions & { eapol: typeof eapol }>[]) {
    const values = format.parse(node)
    expect(opsOf(format, values, values)).toEqual([])
    expect(opsOf(format, format.parse({}), values)).toEqual([
      'set eapol certificate router',
      'set eapol ca-certificate office',
    ])
    expect(opsOf(format, values, { ...values, eapol: blankEapol })).toEqual(['delete eapol'])
  }
})

it('keeps a passphrase of 802.1X until it is removed', () => {
  const eapol = parseEapol({ eapol: { certificate: 'router', passphrase: MASK } })
  expect(eapol.passphrase).toBeUndefined()
  expect(eapolOps([], eapol, eapol)).toEqual([])
  expect(eapolCertificateError({ ...eapol, certificate: '' })).toBeDefined()
  const none = { ...eapol, certificate: '', passphrase: null }
  expect(eapolCertificateError(none)).toBeUndefined()
  expect(eapolOps([], eapol, none)).toEqual([{ op: 'delete', path: ['eapol'] }])
})
