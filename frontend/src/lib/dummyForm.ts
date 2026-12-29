import { formatWith } from './interfaceConfigForm'
import type { InterfaceOptions } from './interfaceOptions'

export type DummyValues = InterfaceOptions & { namespace: string }

export const dummyFormat = formatWith({ namespace: '' }, { namespace: ['netns'] })
