import { fieldOps, readFields, type FieldPaths } from './configOps'
import { withNode, type InterfaceFormat } from './interfaceConfigForm'
import { blankInterfaceOptions, interfaceOptionOps, parseInterfaceOptions, type InterfaceOptions } from './interfaceOptions'

export interface DummyValues extends InterfaceOptions {
  namespace: string
}

const blankDummy: DummyValues = { ...blankInterfaceOptions, namespace: '' }

type OwnFields = Omit<DummyValues, keyof InterfaceOptions>

const DUMMY_PATHS: FieldPaths<OwnFields> = { namespace: ['netns'] }

export const dummyFormat: InterfaceFormat<DummyValues> = {
  blank: blankDummy,
  parse: (node) => ({ ...readFields<OwnFields>(node, blankDummy, DUMMY_PATHS), ...parseInterfaceOptions(node) }),
  toOps: (path, before, after) =>
    withNode(path, before, [
      ...interfaceOptionOps(path, before ?? blankDummy, after),
      ...fieldOps<OwnFields>(path, before ?? blankDummy, after, DUMMY_PATHS),
    ]),
}
