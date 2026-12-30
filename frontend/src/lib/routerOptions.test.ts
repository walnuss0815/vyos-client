import { describe, expect, it } from 'vitest'
import { hasOption, hasOptionOrValue, missingOption, type OptionTree } from './routerOptions'

// From JSON, as in the app.
const options = JSON.parse(`{
  "interfaces": {
    "ethernet": {"*": {
      "mtu": {},
      "address": {},
      "ip": {"disable-forwarding": {}},
      "vif": {"*": {"mtu": {}}}
    }},
    "bridge": {"*": {"member": {"interface": {"*": {}}}}}
  },
  "firewall": {"group": {"interface-group": {"*": {"interface": {}}}}}
}`) as OptionTree

const words = (path: string) => path.split(' ')

describe('hasOption', () => {
  it.each([
    'interfaces',
    'interfaces ethernet',
    'interfaces ethernet eth0',
    'interfaces ethernet eth0 mtu',
    'interfaces ethernet eth0 ip',
    'interfaces ethernet eth0 ip disable-forwarding',
    'interfaces ethernet eth0 vif',
    'interfaces ethernet eth0 vif 10',
    'interfaces ethernet eth0 vif 10 mtu',
    'interfaces bridge br0 member interface eth1',
  ])('knows %s', (path) => expect(hasOption(options, words(path))).toBe(true))

  it.each([
    'vpp',
    'interfaces dummy dum0',
    'interfaces ethernet eth0 speed',
    'interfaces ethernet eth0 vif 10 ip',
    'interfaces ethernet eth0 vif 10 vif 20',
    // Lists need a name, and only one.
    'interfaces ethernet mtu mtu mtu',
    'interfaces mtu',
    // Not the marker of a list, but a word that isn't an option.
    'interfaces *',
    '*',
  ])('does not know %s', (path) => expect(hasOption(options, words(path))).toBe(false))

  it.each(['mtu', '*', 'eth*', 'a.b', '10.0.0.0/8', '2001:db8::/32', 'with space', '', 'constructor', '__proto__'])(
    'takes %j as the name of a list entry',
    (name) => {
      expect(hasOption(options, ['interfaces', 'ethernet', name, 'mtu'])).toBe(true)
      expect(hasOption(options, ['interfaces', 'ethernet', name, 'speed'])).toBe(false)
      expect(hasOption(options, ['firewall', 'group', 'interface-group', name])).toBe(true)
    },
  )

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('does not take %s for an option', (word) => {
    expect(hasOption(options, [word])).toBe(false)
    expect(hasOption(options, ['interfaces', word])).toBe(false)
    expect(hasOption(options, ['interfaces', 'ethernet', 'eth0', word])).toBe(false)
    expect(hasOption(options, ['interfaces', word, word])).toBe(false)
  })

  it('knows everything without a tree', () => {
    expect(hasOption(null, ['anything'])).toBe(true)
    expect(hasOption(undefined, ['anything'])).toBe(true)
  })

  // On some versions, `flow-isolation` has a value, on others options below it.
  it('does not take a value for an option', () => {
    expect(hasOption(options, words('interfaces ethernet eth0 mtu 1500'))).toBe(false)
  })
})

describe('missingOption', () => {
  const missing = (text: string, value?: string) => missingOption(options, { op: 'set', path: words(text), value })

  it('takes the value apart or in the path', () => {
    expect(missing('interfaces ethernet eth0 mtu', '1500')).toBeUndefined()
    expect(missing('interfaces ethernet eth0 mtu 1500')).toBeUndefined()
    expect(missing('interfaces ethernet', 'eth0')).toBeUndefined()
  })

  it('names the option without what comes behind it', () => {
    expect(missing('interfaces ethernet eth0 speed', '1000')).toEqual(words('interfaces ethernet eth0 speed'))
    expect(missing('vpp settings interface eth1')).toEqual(['vpp'])
    // Has options below it here, and a value on other versions.
    expect(missing('interfaces ethernet eth0 ip', '1500')).toEqual(words('interfaces ethernet eth0 ip'))
  })

  it('only looks at set, and at nothing without a tree', () => {
    expect(missingOption(options, { op: 'delete', path: ['vpp'] })).toBeUndefined()
    expect(missingOption(options, { op: 'comment', path: ['vpp'], value: 'x' })).toBeUndefined()
    expect(missingOption(null, { op: 'set', path: ['vpp'] })).toBeUndefined()
  })
})

describe('hasOptionOrValue', () => {
  it('allows one value behind an option', () => {
    expect(hasOptionOrValue(options, words('interfaces ethernet eth0 mtu'))).toBe(true)
    expect(hasOptionOrValue(options, words('interfaces ethernet eth0 mtu 1500'))).toBe(true)
    expect(hasOptionOrValue(options, words('interfaces ethernet eth0 address constructor'))).toBe(true)
    expect(hasOptionOrValue(options, words('interfaces ethernet eth0 mtu 1500 1500'))).toBe(false)
  })

  it('allows none where other options are, or for an option that is missing', () => {
    expect(hasOptionOrValue(options, words('interfaces ethernet eth0 ip 1500'))).toBe(false)
    expect(hasOptionOrValue(options, words('interfaces ethernet eth0 speed 1000'))).toBe(false)
    expect(hasOptionOrValue(options, words('interfaces ethernet eth0 speed'))).toBe(false)
    expect(hasOptionOrValue(options, ['vpp'])).toBe(false)
  })

  it('allows everything without a tree', () => {
    expect(hasOptionOrValue(null, ['anything', 'at', 'all'])).toBe(true)
  })
})
