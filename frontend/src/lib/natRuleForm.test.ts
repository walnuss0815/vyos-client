import { describe, expect, it } from 'vitest'
import { blankRuleFormValues, evenWeights, ruleFormToOps, ruleToFormValues } from './natRuleForm'
import type { NATRule } from './natTypes'

function emptyRule(kind: NATRule['kind'], overrides: Partial<NATRule> = {}): NATRule {
  return {
    kind,
    number: '100',
    otherConditions: false,
    source: { other: false },
    destination: { other: false },
    disabled: false,
    exclude: false,
    log: false,
    backends: [],
    hash: [],
    ...overrides,
  }
}

describe('ruleFormToOps - creating a new source rule', () => {
  it('queues nothing for a blank form', () => {
    expect(ruleFormToOps('source', '100', undefined, blankRuleFormValues())).toEqual([])
  })

  it('queues masquerade translation with an outbound interface and source match', () => {
    const values = blankRuleFormValues()
    values.interfaceName = 'eth0'
    values.source.address = '192.168.0.0/24'
    values.translationAddress = 'masquerade'

    const ops = ruleFormToOps('source', '100', undefined, values)

    expect(ops).toEqual(
      expect.arrayContaining([
        { op: 'set', path: ['nat', 'source', 'rule', '100', 'source', 'address'], value: '192.168.0.0/24' },
        { op: 'set', path: ['nat', 'source', 'rule', '100', 'translation', 'address'], value: 'masquerade' },
        { op: 'set', path: ['nat', 'source', 'rule', '100', 'outbound-interface', 'name'], value: 'eth0' },
      ]),
    )
    expect(ops).toHaveLength(3)
  })

  it('queues group matching', () => {
    const values = blankRuleFormValues()
    values.source.addressGroup = 'LAN_HOSTS'
    values.destination.portGroup = 'WEB_PORTS'

    const ops = ruleFormToOps('source', '100', undefined, values)

    expect(ops).toContainEqual({
      op: 'set',
      path: ['nat', 'source', 'rule', '100', 'source', 'group', 'address-group'],
      value: 'LAN_HOSTS',
    })
    expect(ops).toContainEqual({
      op: 'set',
      path: ['nat', 'source', 'rule', '100', 'destination', 'group', 'port-group'],
      value: 'WEB_PORTS',
    })
  })

  it('queues disable/exclude/log flags', () => {
    const values = blankRuleFormValues()
    values.disabled = true
    values.exclude = true
    values.log = true

    const ops = ruleFormToOps('source', '100', undefined, values)

    expect(ops).toEqual(
      expect.arrayContaining([
        { op: 'set', path: ['nat', 'source', 'rule', '100', 'disable'] },
        { op: 'set', path: ['nat', 'source', 'rule', '100', 'exclude'] },
        { op: 'set', path: ['nat', 'source', 'rule', '100', 'log'] },
      ]),
    )
  })
})

describe('ruleFormToOps - creating a new destination rule', () => {
  it('uses inbound-interface instead of outbound-interface', () => {
    const values = blankRuleFormValues()
    values.interfaceName = 'eth0'

    const ops = ruleFormToOps('destination', '10', undefined, values)

    expect(ops).toEqual([
      { op: 'set', path: ['nat', 'destination', 'rule', '10', 'inbound-interface', 'name'], value: 'eth0' },
    ])
  })

  it('queues a port-forward: destination port + protocol + translation address/port', () => {
    const values = blankRuleFormValues()
    values.destination.port = '80'
    values.protocol = 'tcp'
    values.translationAddress = '192.168.0.100'
    values.translationPort = '8080'

    const ops = ruleFormToOps('destination', '10', undefined, values)

    expect(ops).toEqual(
      expect.arrayContaining([
        { op: 'set', path: ['nat', 'destination', 'rule', '10', 'destination', 'port'], value: '80' },
        { op: 'set', path: ['nat', 'destination', 'rule', '10', 'protocol'], value: 'tcp' },
        {
          op: 'set',
          path: ['nat', 'destination', 'rule', '10', 'translation', 'address'],
          value: '192.168.0.100',
        },
        { op: 'set', path: ['nat', 'destination', 'rule', '10', 'translation', 'port'], value: '8080' },
      ]),
    )
  })

  it('queues a redirect-to-localhost rule', () => {
    const values = blankRuleFormValues()
    values.redirectPort = '22'

    const ops = ruleFormToOps('destination', '10', undefined, values)

    expect(ops).toEqual([
      { op: 'set', path: ['nat', 'destination', 'rule', '10', 'translation', 'redirect', 'port'], value: '22' },
    ])
  })
})

describe('ruleFormToOps - editing an existing rule', () => {
  it('queues nothing when unchanged', () => {
    const rule = emptyRule('source', { translationAddress: 'masquerade' })
    expect(ruleFormToOps('source', '100', rule, ruleToFormValues(rule))).toEqual([])
  })

  it('diffs a single field', () => {
    const rule = emptyRule('source', { protocol: 'tcp' })
    const values = ruleToFormValues(rule)
    values.protocol = 'udp'

    const ops = ruleFormToOps('source', '100', rule, values)

    expect(ops).toEqual([
      { op: 'set', path: ['nat', 'source', 'rule', '100', 'protocol'], value: 'udp' },
    ])
  })

  it('queues a delete when a field is cleared', () => {
    const rule = emptyRule('source', { description: 'old' })
    const values = ruleToFormValues(rule)
    values.description = ''

    const ops = ruleFormToOps('source', '100', rule, values)

    expect(ops).toEqual([{ op: 'delete', path: ['nat', 'source', 'rule', '100', 'description'] }])
  })

  it('diffs the interface field using the correct path for the rule kind', () => {
    const rule = emptyRule('destination', { interfaceName: 'eth0' })
    const values = ruleToFormValues(rule)
    values.interfaceName = 'eth1'

    const ops = ruleFormToOps('destination', '10', rule, values)

    expect(ops).toEqual([
      {
        op: 'set',
        path: ['nat', 'destination', 'rule', '10', 'inbound-interface', 'name'],
        value: 'eth1',
      },
    ])
  })

  it('deletes the interface node, not just the name', () => {
    const rule = emptyRule('source', { interfaceName: 'eth0' })

    const ops = ruleFormToOps('source', '100', rule, { ...ruleToFormValues(rule), interfaceName: '' })

    expect(ops).toEqual([{ op: 'delete', path: ['nat', 'source', 'rule', '100', 'outbound-interface'] }])
  })

  it('ends the redirect when an address replaces it', () => {
    const rule = emptyRule('destination', { redirectPort: '22' })
    const values = { ...ruleToFormValues(rule), redirectPort: '', translationAddress: '192.0.2.5' }

    const path = ['nat', 'destination', 'rule', '100', 'translation']
    expect(ruleFormToOps('destination', '100', rule, values)).toEqual([
      { op: 'set', path: [...path, 'address'], value: '192.0.2.5' },
      { op: 'delete', path: [...path, 'redirect'] },
    ])
  })

  it('ignores spaces around a value', () => {
    const rule = emptyRule('source', { protocol: 'tcp', interfaceName: 'eth0' })
    const values = { ...ruleToFormValues(rule), protocol: 'tcp ', interfaceName: ' eth0', description: ' ' }
    expect(ruleFormToOps('source', '100', rule, values)).toEqual([])
  })

  it('queues a flag delete when unchecked', () => {
    const rule = emptyRule('source', { exclude: true })
    const values = ruleToFormValues(rule)
    values.exclude = false

    const ops = ruleFormToOps('source', '100', rule, values)

    expect(ops).toEqual([{ op: 'delete', path: ['nat', 'source', 'rule', '100', 'exclude'] }])
  })
})

describe('load balancing, mappings and rare conditions', () => {
  const path = (...rest: string[]) => ['nat', 'destination', 'rule', '100', ...rest]
  const balanced = emptyRule('destination', {
    interfaceGroup: 'WAN',
    backends: [
      { address: '192.0.2.5', weight: '50' },
      { address: '192.0.2.6', weight: '50' },
    ],
    hash: ['source-address'],
  })
  const change = (values: Partial<ReturnType<typeof blankRuleFormValues>>) =>
    ruleFormToOps('destination', '100', balanced, { ...ruleToFormValues(balanced), ...values })

  it('queues a new rule with all of them', () => {
    const values = blankRuleFormValues()
    Object.assign(values, {
      interfaceGroup: 'WAN',
      packetType: 'host',
      addressMapping: 'persistent',
      portMapping: 'random',
      backends: [{ address: ' 192.0.2.5 ', weight: '100' }],
      hash: ['source-address'],
    })
    values.source.fqdn = 'example.com'
    values.destination.domainGroup = 'SHOPS'

    expect(ruleFormToOps('destination', '100', undefined, values)).toEqual([
      { op: 'set', path: path('packet-type'), value: 'host' },
      { op: 'set', path: path('source', 'fqdn'), value: 'example.com' },
      { op: 'set', path: path('destination', 'group', 'domain-group'), value: 'SHOPS' },
      { op: 'set', path: path('translation', 'options', 'address-mapping'), value: 'persistent' },
      { op: 'set', path: path('translation', 'options', 'port-mapping'), value: 'random' },
      { op: 'set', path: path('inbound-interface', 'group'), value: 'WAN' },
      { op: 'set', path: path('load-balance', 'backend', '192.0.2.5', 'weight'), value: '100' },
      { op: 'set', path: path('load-balance', 'hash'), value: 'source-address', additive: true },
    ])
  })

  it('changes single backends', () => {
    expect(change({ backends: [{ address: '192.0.2.5', weight: '100' }], hash: [] })).toEqual([
      { op: 'delete', path: path('load-balance', 'backend', '192.0.2.6') },
      { op: 'set', path: path('load-balance', 'backend', '192.0.2.5', 'weight'), value: '100' },
      { op: 'delete', path: path('load-balance', 'hash'), value: 'source-address' },
    ])
  })

  it('leaves nothing of the load balancing without backends', () => {
    expect(change({ backends: [], translationAddress: '192.0.2.7' })).toEqual([
      { op: 'set', path: path('translation', 'address'), value: '192.0.2.7' },
      { op: 'delete', path: path('load-balance') },
    ])
  })

  it('replaces an interface group by an interface, or deletes the node', () => {
    expect(change({ interfaceGroup: '', interfaceName: 'eth0' })).toEqual([
      { op: 'set', path: path('inbound-interface', 'name'), value: 'eth0' },
      { op: 'delete', path: path('inbound-interface', 'group') },
    ])
    expect(change({ interfaceGroup: '' })).toEqual([{ op: 'delete', path: path('inbound-interface') }])
  })

  it('shares connections evenly with weights that add up to 100', () => {
    const backends = ['192.0.2.1', '192.0.2.2', '192.0.2.3'].map((address) => ({ address, weight: '' }))
    expect(evenWeights(backends).map(({ weight }) => weight)).toEqual(['34', '33', '33'])
  })
})
