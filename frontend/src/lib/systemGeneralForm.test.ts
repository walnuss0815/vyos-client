import { describe, expect, it } from 'vitest'
import { generalFormToOps, generalToFormValues, hostMappingFormToOps } from './systemGeneralForm'

const blank = generalToFormValues({ nameServers: [], domainSearch: [] })
const management = ['system', 'config-management']
const action = [...management, 'commit-confirm', 'action']
const revisions = [...management, 'commit-revisions']

describe('generalFormToOps', () => {
  it('queues nothing when unchanged', () => {
    expect(generalFormToOps(blank, blank)).toEqual([])
  })

  it('queues only what changed', () => {
    const before = { ...blank, hostName: 'r1', timeZone: 'UTC', nameServers: ['192.0.2.1'], domainSearch: ['a.example'] }
    const after = { ...before, hostName: ' r2 ', timeZone: '', nameServers: ['192.0.2.2'] }
    expect(generalFormToOps(before, after)).toEqual([
      { op: 'set', path: ['system', 'host-name'], value: 'r2' },
      { op: 'delete', path: ['system', 'time-zone'] },
      { op: 'set', path: ['system', 'name-server'], value: '192.0.2.2', additive: true },
      { op: 'delete', path: ['system', 'name-server'], value: '192.0.2.1' },
    ])
  })

  it('keeps old revisions for reload, which VyOS rejects otherwise', () => {
    expect(generalFormToOps(blank, { ...blank, undoAction: 'reload' })).toEqual([
      { op: 'set', path: action, value: 'reload' },
      { op: 'set', path: revisions, value: '100' },
    ])
  })

  it('leaves the number of revisions as it is', () => {
    const before = { ...blank, commitRevisions: '20' }
    expect(generalFormToOps(before, { ...before, undoAction: 'reload' })).toEqual([
      { op: 'set', path: action, value: 'reload' },
    ])
    expect(generalFormToOps({ ...before, undoAction: 'reload' }, before)).toEqual([
      { op: 'delete', path: [...management, 'commit-confirm'] },
    ])
  })
})

it('changes the addresses and aliases of a host name', () => {
  const path = ['system', 'static-host-mapping', 'host-name', 'nas']
  expect(hostMappingFormToOps('nas', undefined, { addresses: ['192.0.2.1', '2001:db8::1'], aliases: ['files'] })).toEqual([
    { op: 'set', path: [...path, 'inet'], value: '192.0.2.1', additive: true },
    { op: 'set', path: [...path, 'inet'], value: '2001:db8::1', additive: true },
    { op: 'set', path: [...path, 'alias'], value: 'files', additive: true },
  ])
  const before = { hostName: 'nas', addresses: ['192.0.2.1'], aliases: ['files'] }
  expect(hostMappingFormToOps('nas', before, { addresses: ['192.0.2.1'], aliases: [] })).toEqual([
    { op: 'delete', path: [...path, 'alias'], value: 'files' },
  ])
})
