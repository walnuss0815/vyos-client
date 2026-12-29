import { describe, expect, it } from 'vitest'
import {
  blankFilterGroup,
  blankFilterRule,
  filterGroupNameError,
  filterGroupToOps,
  filterPeriodToOps,
  filterProblems,
  filterRuleToOps,
  listsTaskOf,
  listsTaskOps,
  parseFilterGroups,
  parseFilterPeriods,
  parseFilterRules,
  parseUrlFilter,
  redirectUrlError,
  startUrlFilterOps,
  urlFilterToOps,
} from './serviceWebproxyFilterForm'
import { applyOp, type Queued } from './queuedRows'
import { blankTask, parseTasks, type SystemTask } from './systemTaskForm'

const PATH = ['service', 'webproxy', 'url-filtering', 'squidguard']
const FILTER = {
  'local-block': ['bad.example', 'worse.example'],
  log: 'adult',
  'auto-update': { 'update-hour': '4' },
  'source-group': { kids: { address: '192.168.1.0/28', user: 'tim' } },
  rule: { '10': { 'source-group': 'kids', 'block-category': 'adult', 'time-period': 'school' } },
  'time-period': { school: { days: { weekdays: { time: '08:00-13:00' }, Sun: {} } } },
}
const service = { webproxy: { 'url-filtering': { squidguard: FILTER } } }

describe('the filter', () => {
  const filter = parseUrlFilter({ squidguard: FILTER, disable: {} })

  it('is off without its own node', () => {
    expect(filter).toMatchObject({ enabled: true, disabled: true, log: ['adult'], updateHour: '4' })
    expect(parseUrlFilter({}).enabled).toBe(false)
  })

  it('leaves the logged categories as they are, and removes the empty node of the update', () => {
    expect(urlFilterToOps(filter, { ...filter })).toEqual([])
    expect(urlFilterToOps(filter, { ...filter, blockedDomains: ['bad.example'], updateHour: '' })).toEqual([
      { op: 'delete', path: [...PATH, 'local-block'], value: 'worse.example' },
      { op: 'delete', path: [...PATH, 'auto-update'] },
    ])
  })

  it('can start empty', () => {
    const blank = parseUrlFilter(undefined)
    expect(startUrlFilterOps(blank, blank)).toEqual([{ op: 'set', path: PATH }])
    expect(startUrlFilterOps(blank, { ...blank, safeSearch: true })).toHaveLength(1)
  })
})

describe('rules, groups and times', () => {
  const [rule] = parseFilterRules(service)
  const [group] = parseFilterGroups(service)
  const [period] = parseFilterPeriods(service)

  it('are read and queued', () => {
    expect(rule).toMatchObject({ name: '10', sourceGroup: 'kids', blockedCategories: ['adult'], timePeriod: 'school' })
    expect(filterRuleToOps(rule, { ...rule, timePeriod: '', defaultAction: 'block' })).toEqual([
      { op: 'set', path: [...PATH, 'rule', '10', 'default-action'], value: 'block' },
      { op: 'delete', path: [...PATH, 'rule', '10', 'time-period'] },
    ])
    expect(group).toMatchObject({ addresses: ['192.168.1.0/28'], users: 'tim' })
    expect(filterGroupToOps(undefined, { ...blankFilterGroup(), name: ' new ' })).toEqual([
      { op: 'set', path: [...PATH, 'source-group', 'new'] },
    ])
    expect(period.days).toEqual([
      { day: 'Sun', time: '' },
      { day: 'weekdays', time: '08:00-13:00' },
    ])
    expect(filterPeriodToOps(period, { ...period, days: [{ day: 'weekdays', time: '' }] })).toEqual([
      { op: 'delete', path: [...PATH, 'time-period', 'school', 'days', 'Sun'] },
      { op: 'delete', path: [...PATH, 'time-period', 'school', 'days', 'weekdays', 'time'] },
    ])
  })

  it('switch off the whole filter if a rule has no usable group', () => {
    expect(filterProblems([rule], [group])).toEqual([])
    expect(filterProblems([rule], [{ ...group, queued: 'deleted' }])[0]).toMatch('does not exist')
    expect(filterProblems([rule], [{ ...group, addresses: [] }])[0]).toMatch('has no addresses')
    expect(filterProblems([blankFilterRule('20')], [group])[0]).toMatch('Rule 20 needs a group')
    expect(filterProblems([{ ...rule, queued: 'deleted' }], [])).toEqual([])
  })
})

it('checks names and pages', () => {
  const isValid = (name: string) => filterGroupNameError(name) === undefined
  expect(['kids', 'kids_2-b.x', 'k', 'my-kids', '1kids'].map(isValid)).toEqual([true, true, false, false, false])
  expect(redirectUrlError('192.0.2.1/blocked.html')).toBeUndefined()
  expect(redirectUrlError('https://example.com')).toMatch('Leave out http://')
})

it('adds a task for the lists and one that has the proxy use them', () => {
  const names = (tasks: Queued<SystemTask>[]) => [...new Set(listsTaskOps(tasks).map(({ path }) => path[3]))]
  expect(names([])).toEqual(['webproxy-lists', 'webproxy-lists-use'])
  const others = ['webproxy-lists', 'webproxy-lists-use'].map((name) => ({ ...blankTask(), name, program: '/bin/a' }))
  expect(names(others)).toEqual(['webproxy-lists-2', 'webproxy-lists-use-2'])
  expect(listsTaskOf([{ ...blankTask(), program: '/bin/webproxy_update_blacklist.sh' }])).toBeDefined()
  expect(listsTaskOf([blankTask()])).toBeUndefined()
})

it('uses the second task again if only the first one is gone', () => {
  const { system } = listsTaskOps([]).reduce(applyOp, {} as unknown) as { system: unknown }
  const use = parseTasks(system).find(({ name }) => name === 'webproxy-lists-use')!
  expect(new Set(listsTaskOps([use]).map(({ path }) => path[3]))).toEqual(new Set(['webproxy-lists']))
  expect(listsTaskOps([{ ...use, queued: 'deleted' }]).map(({ path }) => path[3])).toContain('webproxy-lists-use-2')
})
