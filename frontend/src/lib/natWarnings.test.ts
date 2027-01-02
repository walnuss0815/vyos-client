import { describe, expect, it } from 'vitest'
import { natWarnings } from './natWarnings'
import { blankRuleFormValues, type NATRuleFormValues } from './natRuleForm'
import type { NATRuleKind } from './natTypes'

const APP = { hostname: '[2001:db8::1]', port: '8443' }

interface Input extends Partial<Omit<NATRuleFormValues, 'source' | 'destination'>> {
  source?: Partial<NATRuleFormValues['source']>
  destination?: Partial<NATRuleFormValues['destination']>
}

function warnings(kind: NATRuleKind, { source, destination, ...input }: Input, app = APP, isOld = false) {
  const blank = blankRuleFormValues()
  return natWarnings(
    kind,
    {
      ...blank,
      ...input,
      source: { ...blank.source, ...source },
      destination: { ...blank.destination, ...destination },
    },
    app,
    isOld,
  )
}

describe('a source rule of NAT66', () => {
  const rule = { interfaceName: 'eth0', source: { address: 'fd00:1::/64' }, translationAddress: '2001:db8:1::/64' }

  it('can translate a prefix to one of the same or a larger size', () => {
    expect(warnings('source66', rule)).toEqual([])
    expect(warnings('source66', { ...rule, translationAddress: '2001:db8:1::/48' })).toEqual([])
    expect(warnings('source66', { ...rule, translationAddress: 'masquerade' })).toEqual([])
  })

  it('gives several devices the same address with a smaller prefix', () => {
    expect(warnings('source66', { ...rule, source: { address: 'fd00:1::/48' } })).toEqual([
      '2001:db8:1::/64 is smaller than fd00:1::/48, so several devices can end up with the same address. Use a prefix with /48.',
    ])
  })

  it('has no use for a port with a prefix', () => {
    expect(warnings('source66', { ...rule, protocol: 'tcp', translationPort: '5000' })).toEqual([
      'VyOS ignores the translation port together with a prefix.',
    ])
  })

  it('changes connections within the router if nothing limits it', () => {
    const open = { translationAddress: '2001:db8::5' }
    expect(warnings('source66', open)).toEqual([expect.stringMatching(/^Without an outbound interface/)])
    expect(warnings('source66', { ...open, interfaceName: 'eth0' })).toEqual([])
    expect(warnings('source66', { translationAddress: 'masquerade' })).toEqual([])
    expect(warnings('source66', { ...open, disabled: true })).toEqual([])
  })
})

describe('a destination rule of NAT66', () => {
  const rule = { translationAddress: 'fd00::10' }
  const LOCKOUT = [expect.stringMatching(/^If you reach this app over IPv6/)]

  it.each<[string, Input]>([
    ['everything', {}],
    ['the port of the app', { protocol: 'tcp', destination: { port: '80,8000-8500' } }],
    ['all ports but others', { protocol: 'tcp', destination: { port: '!443' } }],
    ['the address of the app', { destination: { address: '2001:db8::1' } }],
    ['its network', { destination: { address: '2001:db8::/64' } }],
    ['all but another address', { destination: { address: '!2001:db8::2' } }],
    ['a group', { protocol: 'tcp', destination: { addressGroup: 'SERVERS' } }],
  ])('can catch the connection to the app: %s', (_, input) => {
    expect(warnings('destination66', { ...rule, ...input })).toEqual(LOCKOUT)
  })

  it.each<[string, Input]>([
    ['other ports', { protocol: 'tcp', destination: { port: 'https' } }],
    ['another protocol', { protocol: 'udp' }],
    ['another address', { destination: { address: '2001:db8::2' } }],
    ['all but the own address', { destination: { address: '!2001:db8::1' } }],
    ['excluded', { exclude: true }],
    ['disabled', { disabled: true }],
    ['no translation', { translationAddress: '' }],
  ])('leaves the connection to the app alone: %s', (_, input) => {
    expect(warnings('destination66', { ...rule, ...input })).toEqual([])
  })

  it('counts any address if the app is reached by a name', () => {
    const app = { hostname: 'router.example.com', port: '' }
    const input = { ...rule, protocol: 'tcp', destination: { address: '2001:db8::2', port: 'https' } }
    expect(warnings('destination66', input, app)).toEqual(LOCKOUT)
  })
})

describe('a destination rule for IPv4', () => {
  const app = { hostname: '192.0.2.1', port: '8443' }
  const rule = { protocol: 'tcp', translationAddress: '192.168.1.10' }
  const LOCKOUT = [expect.stringMatching(/^If you reach this app over IPv4/)]

  it.each<[string, Input]>([
    ['everything', {}],
    ['the port of the app', { destination: { port: '8443' } }],
    ['the address of the app', { destination: { address: '192.0.2.1' } }],
    ['its network', { destination: { address: '192.0.2.0/24' } }],
    ['a range with it', { destination: { address: '192.0.2.1-192.0.2.9' } }],
    ['all but another address', { destination: { address: '!192.0.2.2' } }],
    ['a name', { destination: { fqdn: 'router.example.com' } }],
    ['a redirect', { translationAddress: '', redirectPort: '22' }],
    ['load balancing', { translationAddress: '', backends: [{ address: '192.168.1.10', weight: '100' }] }],
  ])('can catch the connection to the app: %s', (_, input) => {
    expect(warnings('destination', { ...rule, ...input }, app)).toEqual(LOCKOUT)
  })

  it.each<[string, Input]>([
    ['a forwarded port', { destination: { port: '443' } }],
    ['another protocol', { protocol: 'udp' }],
    ['another address', { destination: { address: '192.0.2.2' } }],
    ['another range', { destination: { address: '192.0.2.2-192.0.2.9' } }],
    ['all but its network', { destination: { address: '!192.0.2.0/24' } }],
    ['no translation', { translationAddress: '' }],
    ['excluded', { exclude: true }],
  ])('leaves the connection to the app alone: %s', (_, input) => {
    expect(warnings('destination', { ...rule, ...input }, app)).toEqual([])
  })
})

describe('a rule of the other family than the address of the app', () => {
  const rule = { protocol: 'tcp', translationAddress: '192.168.1.10' }

  it('leaves an IPv6 connection alone in a rule for IPv4, and the other way around', () => {
    expect(warnings('destination', rule, { hostname: '[2001:db8::1]', port: '' })).toEqual([])
    expect(warnings('destination66', { ...rule, translationAddress: 'fd00::10' }, { hostname: '192.0.2.1', port: '' })).toEqual([])
    expect(warnings('destination', rule, { hostname: 'router.example.com', port: '' })).toHaveLength(1)
  })
})

describe('a tunnel in the address bar', () => {
  it.each(['localhost', '127.0.0.1', '[::1]'])('counts as any address of both families: %s', (hostname) => {
    const app = { hostname, port: '8443' }
    const rule = { protocol: 'tcp', destination: { address: '192.0.2.1', port: '8443' }, translationAddress: '192.168.1.10' }
    expect(warnings('destination', rule, app)).toHaveLength(1)
    const rule66 = { ...rule, destination: { address: '2001:db8::1', port: '8443' }, translationAddress: 'fd00::10' }
    expect(warnings('destination66', rule66, app)).toHaveLength(1)
  })
})

describe('load balancing', () => {
  const rule = { interfaceName: 'eth0', backends: [{ address: '203.0.113.5', weight: '100' }] }

  it.each<[string, Input, RegExp, RegExp[]]>([
    ['an address', { translationAddress: 'masquerade' }, /rejects .* with a translation address/, [/ignores the translation address/]],
    ['a port', { translationPort: '8080' }, /with a translation port or a mapping/, []],
    ['a mapping', { portMapping: 'random' }, /with a translation port or a mapping/, []],
  ])('is rejected by older versions together with %s', (_, input, old, current) => {
    expect(warnings('source', { ...rule, ...input }, APP, true)).toEqual([expect.stringMatching(old)])
    expect(warnings('source', { ...rule, ...input })).toEqual(current.map((text) => expect.stringMatching(text)))
  })

  it('is fine alone', () => {
    expect(warnings('source', { ...rule, addressMapping: 'random', portMapping: 'none' })).toEqual([])
  })
})
