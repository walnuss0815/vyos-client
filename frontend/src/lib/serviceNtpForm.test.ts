import { expect, it } from 'vitest'
import { BLANK_NTP_SERVER, ntpServerToOps, ntpToOps, parseNtp, parseNtpServers } from './serviceNtpForm'

const PATH = ['service', 'ntp']
const NODE = {
  server: { '0.pool.ntp.org': { pool: {}, prefer: {}, minpoll: '4' }, '192.0.2.1': {} },
  'allow-client': { address: '192.0.2.0/24' },
  'listen-address': ['192.0.2.1', '2001:db8::1'],
  vrf: 'red',
  ptp: { port: '320' },
}

it('reads the settings and servers', () => {
  expect(parseNtp(undefined).enabled).toBe(false)
  expect(parseNtp(NODE)).toEqual({
    enabled: true,
    ptpPort: '320',
    timestamping: [],
    allowClientAddresses: ['192.0.2.0/24'],
    listenAddresses: ['192.0.2.1', '2001:db8::1'],
    sourceAddresses: [],
    interface: '',
    sourceInterface: '',
    vrf: 'red',
    leapSecond: '',
    localStratum: '',
    ptp: true,
  })
  expect(parseNtpServers(NODE)).toEqual([
    { ...BLANK_NTP_SERVER, name: '0.pool.ntp.org', minPoll: '4', pool: true, prefer: true },
    { ...BLANK_NTP_SERVER, name: '192.0.2.1' },
  ])
})

it('queues the differences', () => {
  const before = parseNtp(NODE)
  expect(ntpToOps(before, before)).toEqual([])
  expect(ntpToOps(before, { ...before, listenAddresses: ['192.0.2.1'], vrf: '', leapSecond: 'smear' })).toEqual([
    { op: 'delete', path: [...PATH, 'listen-address'], value: '2001:db8::1' },
    { op: 'delete', path: [...PATH, 'vrf'] },
    { op: 'set', path: [...PATH, 'leap-second'], value: 'smear' },
  ])
})

it('adds and changes a server', () => {
  const path = [...PATH, 'server', '192.0.2.1']
  expect(ntpServerToOps('192.0.2.1', undefined, BLANK_NTP_SERVER)).toEqual([{ op: 'set', path }])
  expect(ntpServerToOps('192.0.2.1', { ...BLANK_NTP_SERVER, pool: true }, { ...BLANK_NTP_SERVER, nts: true })).toEqual([
    { op: 'delete', path: [...path, 'pool'] },
    { op: 'set', path: [...path, 'nts'] },
  ])
})
