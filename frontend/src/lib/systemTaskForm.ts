import { fieldOps, readFields, type FieldPaths } from './configOps'
import { child, childEntries } from './configTree'
import { quotesError } from './fieldChecks'
import type { ConfigOp } from './vyosApi'

export type TaskSchedule = 'interval' | 'cron'

export interface SystemTask {
  name: string
  schedule: TaskSchedule
  /** Such as "30m". Without a unit, it is in minutes. */
  interval: string
  cron: string
  program: string
  arguments: string
}

type TaskFields = Pick<SystemTask, 'interval' | 'cron' | 'program' | 'arguments'>

const PATHS: FieldPaths<TaskFields> = {
  interval: ['interval'],
  cron: ['crontab-spec'],
  program: ['executable', 'path'],
  arguments: ['executable', 'arguments'],
}

/** The units of an interval, and how much VyOS allows of each. */
export const INTERVAL_UNITS = { minutes: ['m', 60], hours: ['h', 24], days: ['d', 31] } as const
export type IntervalUnit = keyof typeof INTERVAL_UNITS

export const taskPath = (...rest: string[]) => ['system', 'task-scheduler', 'task', ...rest]

export const blankTask = (): SystemTask => ({
  name: '',
  schedule: 'interval',
  interval: '',
  cron: '',
  program: '',
  arguments: '',
})

/** `name`, or with a number if there is such a task already. */
export function freeTaskName(name: string, tasks: SystemTask[]): string {
  const isTaken = (candidate: string) => tasks.some((task) => task.name === candidate)
  let free = name
  for (let i = 2; isTaken(free); i++) free = `${name}-${i}`
  return free
}

export function parseTasks(system: unknown): SystemTask[] {
  return childEntries(child(system, 'task-scheduler'), 'task').map(([name, node]) => {
    const fields = readFields<TaskFields>(node, blankTask(), PATHS)
    return { ...fields, name, schedule: fields.cron ? 'cron' : 'interval' }
  })
}

/** VyOS accepts only one kind of schedule, so the other one is removed. */
export function taskToOps(before: SystemTask | undefined, after: SystemTask): ConfigOp[] {
  const kept = after.schedule === 'cron' ? { ...after, interval: '' } : { ...after, cron: '' }
  return fieldOps<TaskFields>(taskPath(after.name.trim()), before ?? blankTask(), kept, PATHS)
}

export function splitInterval(interval: string): { count: string; unit: IntervalUnit } {
  const suffix = interval.at(-1)
  if (suffix === 'h') return { count: interval.slice(0, -1), unit: 'hours' }
  if (suffix === 'd') return { count: interval.slice(0, -1), unit: 'days' }
  return { count: interval.replace(/m$/, ''), unit: 'minutes' }
}

export const joinInterval = (count: string, unit: IntervalUnit) => count.trim() + INTERVAL_UNITS[unit][0]

export function intervalError(interval: string): string | undefined {
  const { count, unit } = splitInterval(interval)
  const max = INTERVAL_UNITS[unit][1]
  if (count && !(/^[1-9]\d*$/.test(count) && Number(count) <= max)) return `Enter a number from 1 to ${max}.`
}

/** Whether cron can read the times. VyOS doesn't check it. */
export const isCronSpec = (spec: string) =>
  /^(@(reboot|yearly|annually|monthly|weekly|daily|midnight|hourly)|([\d*][^\s]*\s+){2}[\d*][^\s]*\s+[\da-z*][^\s]*\s+[\da-z*][^\s]*)$/i.test(
    spec.trim(),
  )

export function describeSchedule({ schedule, interval, cron }: SystemTask): string {
  if (schedule === 'cron') return cron
  const { count, unit } = splitInterval(interval)
  return count === '1' ? `every ${unit.slice(0, -1)}` : `every ${count} ${unit}`
}

export function programError(input: string): string | undefined {
  const path = input.trim()
  if (path && !path.startsWith('/')) return 'Enter the whole path, such as /config/scripts/backup.sh.'
  return quotesError(input)
}
