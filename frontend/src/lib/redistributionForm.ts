import { fieldOps, readFields, type FieldPaths } from './configOps'
import { isRecord } from './configTree'
import type { ConfigOp } from './vyosApi'

/** Routes that one routing protocol takes over from another source. */
export interface Redistribution {
  /** Such as "static", or "table 100" for another routing table. */
  source: string
  metric: string
  /** Only OSPF has it. */
  metricType: string
}

const PATHS: FieldPaths<Omit<Redistribution, 'source'>> = { metric: ['metric'], metricType: ['metric-type'] }

export const blankRedistribution = (): Redistribution => ({ source: '', metric: '', metricType: '' })

/** The path below the protocol's `redistribute` node. */
export const redistributionPath = (path: string[], source: string) => [...path, ...source.split(' ')]

export function parseRedistributions(node: unknown): Redistribution[] {
  return Object.entries(isRecord(node) ? node : {})
    .flatMap(([source, options]) =>
      source === 'table' && isRecord(options)
        ? Object.entries(options).map(([table, own]) => [`table ${table}`, own] as const)
        : [[source, options] as const],
    )
    .map(([source, options]) => ({
      ...readFields<Omit<Redistribution, 'source'>>(options, { metric: '', metricType: '' }, PATHS),
      source,
    }))
}

export function redistributionToOps(
  path: string[],
  before: Redistribution | undefined,
  after: Redistribution,
): ConfigOp[] {
  const base = redistributionPath(path, after.source)
  const ops = fieldOps<Omit<Redistribution, 'source'>>(base, before ?? blankRedistribution(), after, PATHS)
  return before ? ops : [{ op: 'set', path: base }, ...ops]
}
