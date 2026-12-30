import { entryOps, fieldOps, readEntries, readFields, type FieldPaths } from './configOps'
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
  /** Only IS-IS has them, and then the options above are empty. */
  levels?: RedistributionLevel[]
}

/** The options for one level of IS-IS. */
export interface RedistributionLevel {
  /** "level-1" or "level-2". */
  level: string
  metric: string
  routeMap: string
}

type Options = Omit<Redistribution, 'source' | 'levels'>

const PATHS: FieldPaths<Options> = { metric: ['metric'], metricType: ['metric-type'], routeMap: ['route-map'] }

const LEVELS = {
  id: 'level' as const,
  blank: { metric: '', routeMap: '' },
  fields: { metric: ['metric'], routeMap: ['route-map'] },
}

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
    .map(([source, options]) => {
      const levels = Object.entries(isRecord(options) ? options : {}).filter(([level]) => level.startsWith('level-'))
      return {
        ...readFields<Options>(options, blankRedistribution(), PATHS),
        source,
        ...(levels.length > 0 && { levels: readEntries<RedistributionLevel, 'level'>(Object.fromEntries(levels), LEVELS) }),
      }
    })
}

export function redistributionToOps(
  path: string[],
  before: Redistribution | undefined,
  after: Redistribution,
): ConfigOp[] {
  const base = redistributionPath(path, after.source)
  const ops = [
    ...fieldOps<Options>(base, before ?? blankRedistribution(), after, PATHS),
    ...entryOps<RedistributionLevel, 'level'>({
      path: base,
      before: before?.levels ?? [],
      after: after.levels ?? [],
      ...LEVELS,
    }),
  ]
  return before ? ops : [{ op: 'set', path: base }, ...ops]
}
