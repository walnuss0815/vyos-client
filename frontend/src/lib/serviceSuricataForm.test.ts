import { describe, expect, it } from 'vitest'
import {
  groupReferenceError,
  hasUsualGroups,
  logPath,
  memberNetworkError,
  memberPortError,
  missingGroups,
  parseSuricata,
  suricataPath,
  suricataToOps,
  updateTaskOf,
  updateTaskOps,
  USUAL_ADDRESS_GROUPS,
  USUAL_PORT_GROUPS,
} from './serviceSuricataForm'
import { applyOp } from './queuedRows'
import { parseTasks } from './systemTaskForm'
import type { ConfigOp } from './vyosApi'

const NONE = parseSuricata(undefined)
const USUAL = { ...NONE, interfaces: ['eth1'], addressGroups: USUAL_ADDRESS_GROUPS, portGroups: USUAL_PORT_GROUPS }
const apply = (ops: ConfigOp[]) => ops.reduce(applyOp, {} as unknown) as Record<string, Record<string, unknown>>

describe('Suricata', () => {
  it('queues the usual groups, and recognises them again', () => {
    const { service } = apply(suricataToOps(NONE, USUAL))
    expect(service.suricata).toMatchObject({
      'address-group': {
        'external-net': { group: ['!home-net'] },
        'home-net': { address: expect.arrayContaining(['10.0.0.0/8']) },
      },
      'port-group': { 'shellcode-ports': { port: ['!80'] } },
    })
    const saved = parseSuricata(service.suricata)
    expect(hasUsualGroups(saved)).toBe(true)
    expect(missingGroups(USUAL_PORT_GROUPS, saved.portGroups)).toEqual([])
    expect(hasUsualGroups({ ...saved, portGroups: saved.portGroups.slice(1) })).toBe(false)
    expect(missingGroups(USUAL_PORT_GROUPS, saved.portGroups.slice(1))).toHaveLength(1)
  })

  it('changes only what was edited', () => {
    const after = { ...USUAL, logDestination: 'syslog', portGroups: USUAL_PORT_GROUPS.slice(1) }
    expect(suricataToOps(USUAL, after)).toEqual([
      { op: 'set', path: suricataPath('log', 'eve', 'filetype'), value: 'syslog' },
      { op: 'delete', path: suricataPath('port-group', 'http-ports') },
    ])
  })

  it('checks groups in groups', () => {
    const groups = [
      { name: 'a', members: [], groups: ['!b'] },
      { name: 'b', members: [], groups: ['c'] },
      { name: 'c', members: [], groups: [] },
    ]
    expect(groupReferenceError('a', '!b', groups)).toBeUndefined()
    expect(groupReferenceError('c', '!a', groups)).toBe('It would include itself.')
    expect(groupReferenceError('c', 'x', groups)).toBe('There is no such group.')
  })

  it('checks networks and ports', () => {
    expect(memberNetworkError('!10.0.0.0/8')).toBeUndefined()
    expect(memberNetworkError('2001:db8::1')).toBeUndefined()
    expect(memberNetworkError('10.1.2.3/8')).toBeDefined()
    expect(memberPortError('!8000-8010')).toBeUndefined()
    expect(memberPortError('90-80')).toBeDefined()
    expect(memberPortError('http')).toBeDefined()
    expect(memberPortError('0')).toBeDefined()
  })

  it('knows where the results are', () => {
    expect(logPath({ logDestination: '', logFile: '' })).toBe('/var/log/suricata/eve.json')
    expect(logPath({ logDestination: 'regular', logFile: '/tmp/a.json' })).toBe('/tmp/a.json')
    expect(logPath({ logDestination: 'syslog', logFile: 'a.json' })).toBeUndefined()
  })

  it('finds the task that it queued', () => {
    const { system } = apply(updateTaskOps('suricata-rules-2'))
    expect(updateTaskOf(parseTasks(system))).toMatchObject({ name: 'suricata-rules-2', cron: '30 4 * * *' })
    expect(updateTaskOf([])).toBeUndefined()
  })
})
