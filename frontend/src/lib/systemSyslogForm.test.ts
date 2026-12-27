import { describe, expect, it } from 'vitest'
import { localRuleFormToOps, remoteFormToOps, remoteToFormValues } from './systemSyslogForm'

const kern = ['system', 'syslog', 'local', 'facility', 'kern']
const host = ['system', 'syslog', 'remote', '192.0.2.1']

describe('localRuleFormToOps', () => {
  it('adds a rule, also without a level', () => {
    expect(localRuleFormToOps(undefined, { facility: 'kern', level: '' })).toEqual([{ op: 'set', path: kern }])
    expect(localRuleFormToOps(undefined, { facility: 'kern', level: 'debug' })).toEqual([
      { op: 'set', path: [...kern, 'level'], value: 'debug' },
    ])
  })

  it('changes the level', () => {
    const before = { facility: 'kern', level: 'debug' }
    expect(localRuleFormToOps(before, before)).toEqual([])
    expect(localRuleFormToOps(before, { ...before, level: '' })).toEqual([{ op: 'delete', path: [...kern, 'level'] }])
  })
})

describe('remoteFormToOps', () => {
  const before = { address: '192.0.2.1', protocol: 'tcp', port: '6514', facilities: [{ facility: 'all', level: 'info' }] }

  it('adds a server with its rules', () => {
    const rules = [
      { facility: 'all', level: '' },
      { facility: 'kern', level: 'debug' },
    ]
    expect(remoteFormToOps('192.0.2.1', undefined, { protocol: '', port: '1514', rules })).toEqual([
      { op: 'set', path: [...host, 'port'], value: '1514' },
      { op: 'set', path: [...host, 'facility', 'all'] },
      { op: 'set', path: [...host, 'facility', 'kern', 'level'], value: 'debug' },
    ])
    expect(remoteFormToOps('192.0.2.1', undefined, { protocol: '', port: '', rules: [] })).toEqual([
      { op: 'set', path: host },
    ])
  })

  it('queues only what changed', () => {
    const values = remoteToFormValues(before)
    expect(remoteFormToOps('192.0.2.1', before, values)).toEqual([])
    expect(
      remoteFormToOps('192.0.2.1', before, { protocol: 'udp', port: '', rules: [{ facility: 'auth', level: '' }] }),
    ).toEqual([
      { op: 'set', path: [...host, 'protocol'], value: 'udp' },
      { op: 'delete', path: [...host, 'port'] },
      { op: 'delete', path: [...host, 'facility', 'all'] },
      { op: 'set', path: [...host, 'facility', 'auth'] },
    ])
  })
})
