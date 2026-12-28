import MoreList, { type PageUse } from '../../components/MoreList'
import { child, childEntries } from '../../lib/configTree'
import { countOf } from '../../lib/countOf'

/** The page of a type of interfaces, by its node in the configuration. */
const typeOf = (node: string, noun: string): PageUse => ({
  paths: [['interfaces', node]],
  isUsed: (interfaces) => childEntries(interfaces, node).length > 0,
  entries: (interfaces) => countOf(childEntries(interfaces, node).length, noun),
})

const USES: Record<string, PageUse> = {
  '/interfaces/more/tunnels': typeOf('tunnel', 'tunnel'),
  '/interfaces/more/vti': typeOf('vti', 'interface'),
  '/interfaces/more/dummy': typeOf('dummy', 'interface'),
  '/interfaces/more/loopback': {
    paths: [['interfaces', 'loopback']],
    // Every router has it, and usually an empty node for it.
    isUsed: (interfaces) => childEntries(child(interfaces, 'loopback'), 'lo').length > 0,
  },
}

/** The rare types of interfaces, and which of them are used. */
export default function MorePage() {
  return <MoreList area="interfaces" uses={USES} kind="Type" error="Failed to load interface configuration." />
}
