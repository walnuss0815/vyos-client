import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child } from './configTree'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'

export interface SstpcValues extends InterfaceOptions {
  server: string
  port: string
  ca: string
  username: string
  password: Secret
  noPeerDns: boolean
  noDefaultRoute: boolean
  routeDistance: string
  isSet: { password: boolean }
}

type OwnFields = Omit<SstpcValues, keyof InterfaceOptions>

const blankSstpc: SstpcValues = {
  ...blankInterfaceOptions,
  server: '',
  port: '',
  ca: '',
  username: '',
  password: undefined,
  noPeerDns: false,
  noDefaultRoute: false,
  routeDistance: '',
  isSet: { password: false },
}

const PATHS: FieldPaths<OwnFields> = {
  server: ['server'],
  port: ['port'],
  ca: ['ssl', 'ca-certificate'],
  username: ['authentication', 'username'],
  password: ['authentication', 'password'],
  noPeerDns: ['no-peer-dns'],
  noDefaultRoute: ['no-default-route'],
  routeDistance: ['default-route-distance'],
}

export const sstpcFormat: InterfaceFormat<SstpcValues> = {
  blank: blankSstpc,
  parse: (node) => ({
    ...readFields<OwnFields>(node, blankSstpc, PATHS),
    ...parseInterfaceOptions(node),
    isSet: { password: child(child(node, 'authentication'), 'password') !== undefined },
  }),
  toOps: (path, before, after) =>
    withNode(path, before, [
      ...interfaceOptionOps(path, before ?? blankSstpc, after),
      // VyOS rejects an empty `authentication`.
      ...fieldOps<OwnFields>(path, before ?? blankSstpc, after, PATHS, [['authentication']]),
    ]),
}
