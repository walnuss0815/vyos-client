import { expect, it } from 'vitest'
import { parseSsh, sshToOps } from './serviceSshForm'

const PATH = ['service', 'ssh']
const NODE = {
  port: ['22', '2222'],
  'access-control': { allow: { user: 'alice' }, deny: { group: ['guests'] } },
  'disable-password-authentication': {},
  'dynamic-protection': { threshold: '10', 'allow-from': '192.0.2.0/24' },
  rekey: { data: '1024', time: '60' },
  vrf: 'default',
}

it('reads the settings', () => {
  expect(parseSsh(undefined).enabled).toBe(false)
  expect(parseSsh({}).enabled).toBe(true)
  expect(parseSsh(NODE)).toMatchObject({
    ports: ['22', '2222'],
    allowUsers: ['alice'],
    denyGroups: ['guests'],
    disablePasswordAuthentication: true,
    dynamicProtection: true,
    threshold: '10',
    allowFrom: ['192.0.2.0/24'],
    rekeyData: '1024',
    vrfs: ['default'],
    loglevel: '',
  })
})

it('queues only what changed', () => {
  const before = parseSsh(NODE)
  expect(sshToOps(before, before)).toEqual([])
  expect(sshToOps(before, { ...before, ports: ['22'], loglevel: 'verbose', threshold: '' })).toEqual([
    { op: 'delete', path: [...PATH, 'port'], value: '2222' },
    { op: 'delete', path: [...PATH, 'dynamic-protection', 'threshold'] },
    { op: 'set', path: [...PATH, 'loglevel'], value: 'verbose' },
  ])
})

it('removes the brute-force protection as a whole, even with edited options', () => {
  const before = parseSsh(NODE)
  expect(sshToOps(before, { ...before, dynamicProtection: false, threshold: '99' })).toEqual([
    { op: 'delete', path: [...PATH, 'dynamic-protection'] },
  ])
})

it('leaves no empty rekey node, which VyOS rejects', () => {
  const before = parseSsh(NODE)
  expect(sshToOps(before, { ...before, rekeyData: '', rekeyTime: '' })).toEqual([
    { op: 'delete', path: [...PATH, 'rekey'] },
  ])
})
