import { describe, expect, it } from 'vitest'
import { BLANK_REMOTE_OPTIONS } from './systemParse'
import {
  blankRemoteFormValues,
  remoteFormToOps,
  remoteToFormValues,
  ruleFormToOps,
  syslogSettingsToOps,
  tlsErrors,
} from './systemSyslogForm'
import type { SyslogRemoteOptions } from './systemTypes'

const local = ['system', 'syslog', 'local', 'facility']
const kern = [...local, 'kern']
const host = ['system', 'syslog', 'remote', '192.0.2.1']

describe('ruleFormToOps', () => {
  it('adds a rule, also without a level', () => {
    expect(ruleFormToOps(local, undefined, { facility: 'kern', level: '' })).toEqual([{ op: 'set', path: kern }])
    expect(ruleFormToOps(local, undefined, { facility: 'kern', level: 'debug' })).toEqual([
      { op: 'set', path: [...kern, 'level'], value: 'debug' },
    ])
  })

  it('changes the level', () => {
    const before = { facility: 'kern', level: 'debug' }
    expect(ruleFormToOps(local, before, before)).toEqual([])
    expect(ruleFormToOps(local, before, { ...before, level: '' })).toEqual([{ op: 'delete', path: [...kern, 'level'] }])
  })
})

describe('remoteFormToOps', () => {
  const before = {
    address: '192.0.2.1',
    protocol: 'tcp',
    port: '6514',
    facilities: [{ facility: 'all', level: 'info' }],
    options: BLANK_REMOTE_OPTIONS,
  }

  it('adds a server with its rules', () => {
    const rules = [
      { facility: 'all', level: '' },
      { facility: 'kern', level: 'debug' },
    ]
    expect(remoteFormToOps('192.0.2.1', undefined, { ...blankRemoteFormValues(), port: '1514', rules })).toEqual([
      { op: 'set', path: [...host, 'port'], value: '1514' },
      { op: 'set', path: [...host, 'facility', 'all'] },
      { op: 'set', path: [...host, 'facility', 'kern', 'level'], value: 'debug' },
    ])
    expect(remoteFormToOps('192.0.2.1', undefined, blankRemoteFormValues())).toEqual([
      { op: 'set', path: host },
    ])
  })

  it('queues only what changed', () => {
    const values = remoteToFormValues(before)
    expect(remoteFormToOps('192.0.2.1', before, values)).toEqual([])
    expect(
      remoteFormToOps('192.0.2.1', before, {
        ...values,
        protocol: 'udp',
        port: '',
        rules: [{ facility: 'auth', level: '' }],
      }),
    ).toEqual([
      { op: 'set', path: [...host, 'protocol'], value: 'udp' },
      { op: 'delete', path: [...host, 'port'] },
      { op: 'delete', path: [...host, 'facility', 'all'] },
      { op: 'set', path: [...host, 'facility', 'auth'] },
    ])
  })
})

describe('TLS', () => {
  const tls: SyslogRemoteOptions = { ...BLANK_REMOTE_OPTIONS, tls: true, authMode: 'name', permittedPeers: ['a'] }
  const values = { ...blankRemoteFormValues(), options: tls }
  const saved = { address: '192.0.2.1', facilities: [], options: tls }

  it('is switched on without options, and off as a whole', () => {
    const on = { ...values, options: { ...BLANK_REMOTE_OPTIONS, tls: true } }
    expect(remoteFormToOps('192.0.2.1', undefined, on)).toEqual([{ op: 'set', path: [...host, 'tls'] }])
    const off = { ...values, options: { ...tls, tls: false, authMode: 'certvalid' } }
    expect(remoteFormToOps('192.0.2.1', saved, off)).toEqual([{ op: 'delete', path: [...host, 'tls'] }])
  })

  it('needs tcp, and a CA and names to check the server', () => {
    expect(tlsErrors(blankRemoteFormValues())).toEqual({})
    expect(tlsErrors({ ...values, options: { ...tls, permittedPeers: [] } })).toEqual({
      protocol: 'TLS needs tcp.',
      caCertificate: 'Needed to check the certificate of the server.',
      permittedPeers: "Enter the name of the server's certificate.",
    })
    const complete = { ...values, protocol: 'tcp', options: { ...tls, caCertificate: 'ca' } }
    expect(Object.values(tlsErrors(complete)).filter(Boolean)).toEqual([])
  })
})

it('removes the node of the marks with its last option', () => {
  const none = { preserveFqdn: false, noMarker: false, markerInterval: '' }
  expect(syslogSettingsToOps({ ...none, markerInterval: '60' }, none)).toEqual([
    { op: 'delete', path: ['system', 'syslog', 'marker'] },
  ])
})
