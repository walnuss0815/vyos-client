import { fieldOps, readFields } from './configOps'
import type { ConfigOp } from './vyosApi'

export type SlaServer = 'owamp-server' | 'twamp-server'

export interface SlaServerValues {
  port: string
}

const PATHS = { port: ['port'] }

export const slaServerPath = (server: SlaServer) => ['service', 'sla', server]

export function parseSlaServer(node: unknown): SlaServerValues & { enabled: boolean } {
  return { ...readFields(node, { port: '' }, PATHS), enabled: node !== undefined }
}

export const slaServerToOps =
  (server: SlaServer) =>
  (before: SlaServerValues, after: SlaServerValues): ConfigOp[] =>
    fieldOps(slaServerPath(server), before, after, PATHS)
