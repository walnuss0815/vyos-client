import { fieldOps, readFields, type FieldPaths, type Secret } from './configOps'
import { child } from './configTree'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'

export interface WwanValues extends InterfaceOptions {
  apn: string
  username: string
  password: Secret
  onDemand: boolean
  isSet: { password: boolean }
}

type OwnFields = Omit<WwanValues, keyof InterfaceOptions>

const nothing: WwanValues = {
  ...blankInterfaceOptions,
  apn: '',
  username: '',
  password: undefined,
  onDemand: false,
  isSet: { password: false },
}

const PATHS: FieldPaths<OwnFields> = {
  apn: ['apn'],
  username: ['authentication', 'username'],
  password: ['authentication', 'password'],
  onDemand: ['connect-on-demand'],
}

export const wwanFormat: InterfaceFormat<WwanValues> = {
  // Without it, the router doesn't use the address of the provider.
  blank: { ...nothing, addresses: ['dhcp'] },
  parse: (node) => ({
    ...readFields<OwnFields>(node, nothing, PATHS),
    ...parseInterfaceOptions(node),
    isSet: { password: child(child(node, 'authentication'), 'password') !== undefined },
  }),
  toOps: (path, before, after) =>
    withNode(path, before, [
      ...interfaceOptionOps(path, before ?? nothing, after),
      // VyOS rejects an empty `authentication`.
      ...fieldOps<OwnFields>(path, before ?? nothing, after, PATHS, [['authentication']]),
    ]),
}
