import { describe, expect, it } from 'vitest'
import {
  blankTask,
  describeSchedule,
  freeTaskName,
  intervalError,
  isCronSpec,
  parseTasks,
  programError,
  taskPath,
  taskToOps,
  type SystemTask,
} from './systemTaskForm'

const SYSTEM = {
  'task-scheduler': {
    task: {
      a: { interval: '5', executable: { path: '/bin/a', arguments: '-x' } },
      b: { 'crontab-spec': '0 3 * * *', executable: { path: '/bin/b' } },
    },
  },
}
const [a, b] = parseTasks(SYSTEM)

it('reads tasks with their schedule', () => {
  expect(a).toEqual({ name: 'a', schedule: 'interval', interval: '5', cron: '', program: '/bin/a', arguments: '-x' })
  expect(b).toMatchObject({ schedule: 'cron', cron: '0 3 * * *' })
  expect(parseTasks(undefined)).toEqual([])
})

it('finds a free name', () => {
  expect(freeTaskName('c', [a, b])).toBe('c')
  expect(freeTaskName('a', [a, b, { ...a, name: 'a-2' }])).toBe('a-3')
})

describe('taskToOps', () => {
  it('adds a task', () => {
    const task: SystemTask = { ...blankTask(), name: ' c ', interval: '2h', cron: 'ignored', program: '/bin/c' }
    expect(taskToOps(undefined, task)).toEqual([
      { op: 'set', path: taskPath('c', 'interval'), value: '2h' },
      { op: 'set', path: taskPath('c', 'executable', 'path'), value: '/bin/c' },
    ])
  })

  it('leaves an interval without a unit as it is', () => {
    expect(taskToOps(a, a)).toEqual([])
  })

  // VyOS rejects a task with both.
  it('replaces one kind of schedule with the other', () => {
    expect(taskToOps(a, { ...a, schedule: 'cron', cron: '@daily' })).toEqual([
      { op: 'delete', path: taskPath('a', 'interval') },
      { op: 'set', path: taskPath('a', 'crontab-spec'), value: '@daily' },
    ])
    expect(taskToOps(b, { ...b, schedule: 'interval', interval: '1d' })).toEqual([
      { op: 'set', path: taskPath('b', 'interval'), value: '1d' },
      { op: 'delete', path: taskPath('b', 'crontab-spec') },
    ])
  })
})

it('checks an interval like VyOS', () => {
  const valid = ['', '5', '60m', '24h', '31d']
  const invalid = ['0', '61', '61m', '25h', '32d', '05', '1.5h', 'xh']
  expect(valid.filter((interval) => intervalError(interval))).toEqual([])
  expect(invalid.filter((interval) => !intervalError(interval))).toEqual([])
})

it('knows what cron can read', () => {
  const valid = ['30 3 * * *', '*/5 1-5,7 * jan mon-fri', '@daily', '0  4 1 1 0']
  const invalid = ['garbage', '30 3 * *', '30 3 * * * *', '@noon', 'a b c d e']
  expect(valid.filter((spec) => !isCronSpec(spec))).toEqual([])
  expect(invalid.filter(isCronSpec)).toEqual([])
})

it('describes the schedule in words', () => {
  const every = (interval: string) => describeSchedule({ ...blankTask(), interval })
  expect(['5', '30m', '1h', '2d'].map(every)).toEqual(['every 5 minutes', 'every 30 minutes', 'every hour', 'every 2 days'])
})

it('needs the whole path of a program', () => {
  expect(programError('/config/scripts/a.sh')).toBeUndefined()
  expect(programError('a.sh')).toMatch(/whole path/)
  expect(programError('/a"b')).toMatch(/quotes/)
})
