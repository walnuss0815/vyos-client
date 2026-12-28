import { describe, expect, it } from 'vitest'
import {
  BLANK_DNS_RECORD,
  describeDnsRecord,
  dnsNameError,
  dnsRecordTitle,
  dnsRecordToOps,
  hasMaskedText,
  parseDnsRecords,
  parseOwnDomains,
  recordNameError,
  recordTextError,
  type DnsRecord,
  type DnsRecordType,
} from './dnsRecordForm'
import { MASK_PLACEHOLDER } from './masking'

const NODE = {
  'authoritative-domain': {
    'example.com': {
      records: {
        a: { nas: { address: ['192.0.2.10', '192.0.2.11'], ttl: '60' }, any: { address: '192.0.2.99', disable: {} } },
        cname: { www: { target: 'nas.example.com' }, any: { target: 'nas.example.com' } },
        mx: { '@': { server: { 'mail.example.com': { priority: '20' }, 'mail2.example.com': {} } } },
        srv: { '_sip._udp': { entry: { '0': { hostname: 'sip.example.com', port: '5060' } } } },
        naptr: { '@': { rule: { '10': { service: 'SIP+D2U', replacement: '_sip._udp.example.com', 'lookup-srv': {} } } } },
        txt: { '@': { value: 'v=spf1 -all' }, 'default._domainkey': { value: MASK_PLACEHOLDER } },
      },
    },
    'empty.example': { records: {} },
    'off.example': { disable: {}, records: {} },
    'unused.example': {},
  },
}
const records = parseDnsRecords(NODE)
const find = (type: DnsRecordType, name: string) =>
  records.find((record) => record.type === type && record.name === name) as DnsRecord
const PATH = ['service', 'dns', 'forwarding', 'authoritative-domain', 'example.com', 'records']
const change = (record: DnsRecord, values: Partial<DnsRecord>) => dnsRecordToOps(record, record, { ...record, ...values })

it('reads domains and whether the router answers for them', () => {
  expect(parseOwnDomains(NODE)).toEqual([
    { name: 'empty.example', disabled: false, answers: true },
    { name: 'example.com', disabled: false, answers: true },
    { name: 'off.example', disabled: true, answers: false },
    { name: 'unused.example', disabled: false, answers: false },
  ])
})

it('describes records with their full name', () => {
  expect(records.map((record) => `${dnsRecordTitle(record)}: ${describeDnsRecord(record)}`)).toEqual([
    'A record *.example.com: 192.0.2.99',
    'A record nas.example.com: 192.0.2.10, 192.0.2.11',
    // Only addresses can have a wildcard.
    'CNAME record any.example.com: nas.example.com',
    'CNAME record www.example.com: nas.example.com',
    'MX record example.com: mail.example.com (20), mail2.example.com (10)',
    'TXT record example.com: v=spf1 -all',
    `TXT record default._domainkey.example.com: ${MASK_PLACEHOLDER}`,
    'SRV record _sip._udp.example.com: sip.example.com port 5060',
    'NAPTR record example.com: SIP+D2U _sip._udp.example.com',
  ])
})

describe('dnsRecordToOps', () => {
  it('queues nothing without a change', () => {
    for (const record of records) expect(change(record, {})).toEqual([])
  })

  it('creates a record with the values of its type only', () => {
    const values = { ...BLANK_DNS_RECORD, values: ['192.0.2.1'], value: 'nas.example.com', ttl: '60', disabled: true }
    const target = { domain: 'example.com', name: 'new' }
    const options = (type: string) => [
      { op: 'set', path: [...PATH, type, 'new', 'ttl'], value: '60' },
      { op: 'set', path: [...PATH, type, 'new', 'disable'] },
    ]
    expect(dnsRecordToOps({ ...target, type: 'a' }, undefined, values)).toEqual([
      { op: 'set', path: [...PATH, 'a', 'new', 'address'], value: '192.0.2.1', additive: true },
      ...options('a'),
    ])
    expect(dnsRecordToOps({ ...target, type: 'cname' }, undefined, values)).toEqual([
      { op: 'set', path: [...PATH, 'cname', 'new', 'target'], value: 'nas.example.com' },
      ...options('cname'),
    ])
  })

  it('changes single values', () => {
    expect(change(find('a', 'nas'), { values: ['192.0.2.11', '192.0.2.12'], ttl: '' })).toEqual([
      { op: 'set', path: [...PATH, 'a', 'nas', 'address'], value: '192.0.2.12', additive: true },
      { op: 'delete', path: [...PATH, 'a', 'nas', 'address'], value: '192.0.2.10' },
      { op: 'delete', path: [...PATH, 'a', 'nas', 'ttl'] },
    ])
    const [first] = find('mx', '@').mailServers
    expect(change(find('mx', '@'), { mailServers: [{ ...first, priority: '5' }] })).toEqual([
      { op: 'delete', path: [...PATH, 'mx', '@', 'server', 'mail2.example.com'] },
      { op: 'set', path: [...PATH, 'mx', '@', 'server', 'mail.example.com', 'priority'], value: '5' },
    ])
    const [host] = find('srv', '_sip._udp').hosts
    expect(change(find('srv', '_sip._udp'), { hosts: [{ ...host, weight: '3' }] })).toEqual([
      { op: 'set', path: [...PATH, 'srv', '_sip._udp', 'entry', '0', 'weight'], value: '3' },
    ])
    const [rule] = find('naptr', '@').rules
    expect(change(find('naptr', '@'), { rules: [{ ...rule, lookupSrv: false, lookupA: true }] })).toEqual([
      { op: 'delete', path: [...PATH, 'naptr', '@', 'rule', '10', 'lookup-srv'] },
      { op: 'set', path: [...PATH, 'naptr', '@', 'rule', '10', 'lookup-a'] },
    ])
  })

  it('replaces a masked text and never sends the placeholder', () => {
    const record = find('txt', 'default._domainkey')
    expect(hasMaskedText(record)).toBe(true)
    expect(hasMaskedText(find('txt', '@'))).toBe(false)
    const path = [...PATH, 'txt', 'default._domainkey']
    expect(change(record, { ttl: '60' })).toEqual([{ op: 'set', path: [...path, 'ttl'], value: '60' }])
    expect(change(record, { newText: 'v=DKIM1; p=abc' })).toEqual([
      { op: 'delete', path: [...path, 'value'] },
      { op: 'set', path: [...path, 'value'], value: 'v=DKIM1; p=abc' },
    ])
  })
})

it('refuses what stops the DNS server', () => {
  expect(dnsNameError('a..b')).toMatch(/single dots/)
  expect(dnsNameError('.foo')).toMatch(/single dots/)
  expect(dnsNameError('nas.example.com.')).toMatch(/dot at the end/)
  expect(dnsNameError('a'.repeat(64))).toMatch(/63/)
  expect(['nas', '_sip._udp', 'a-b.example.com', ''].map(dnsNameError)).toEqual([undefined, undefined, undefined, undefined])
  expect(recordTextError('end\\')).toMatch(/backslash/)
  expect(recordTextError('end\\\\')).toBeUndefined()
  expect(recordTextError("it's")).toMatch(/quotes/)
  expect(recordTextError('"it"')).toMatch(/quotes/)
})

it('leads to the choices for special names', () => {
  expect(recordNameError('@', 'mx')).toMatch(/domain itself/)
  expect(recordNameError('any', 'a')).toMatch(/All other names/)
  expect(recordNameError('*', 'cname')).toMatch(/Only A and AAAA/)
  expect(recordNameError('any', 'cname')).toBeUndefined()
})
