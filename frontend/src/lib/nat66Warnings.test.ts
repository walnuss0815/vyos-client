import { describe, expect, it } from 'vitest'
import { nat66Warnings } from './nat66Warnings'
import { blankRuleFormValues, type NATRuleFormValues } from './natRuleForm'

const APP = { hostname: '[2001:db8::1]', port: '8443' }

interface Input extends Partial<Omit<NATRuleFormValues, 'source' | 'destination'>> {
  source?: Partial<NATRuleFormValues['source']>
  destination?: Partial<NATRuleFormValues['destination']>
}

function warnings(kind: 'source66' | 'destination66', { source, destination, ...input }: Input, app = APP) {
  const blank = blankRuleFormValues()
  return nat66Warnings(
    kind,
    {
      ...blank,
      ...input,
      source: { ...blank.source, ...source },
      destination: { ...blank.destination, ...destination },
    },
    app,
  )
}

describe('a source rule', () => {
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

describe('a destination rule', () => {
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
