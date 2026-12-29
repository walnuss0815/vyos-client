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
  routeMap: string
}

type Options = Omit<Redistribution, 'source'>

const PATHS: FieldPaths<Options> = { metric: ['metric'], metricType: ['metric-type'], routeMap: ['route-map'] }

export const blankRedistribution = (): Redistribution => ({ source: '', metric: '', metricType: '', routeMap: '' })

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
      ...readFields<Options>(options, blankRedistribution(), PATHS),
      source,
    }))
}

export function redistributionToOps(
  path: string[],
  before: Redistribution | undefined,
  after: Redistribution,
): ConfigOp[] {
  const base = redistributionPath(path, after.source)
  const ops = fieldOps<Options>(base, before ?? blankRedistribution(), after, PATHS)
  return before ? ops : [{ op: 'set', path: base }, ...ops]
}
