/** Code that can set any path. It has no fields of its own. */
export const LEFT_OUT = [
  { file: 'src/components/configtree/', reason: 'the Config Tree edits any node' },
  { file: 'src/lib/queuedRows.ts', reason: 'applies queued changes to a configuration' },
  { file: 'src/lib/describeChanges.ts', reason: 'describes queued changes' },
  { file: 'src/lib/vyosApi.ts', reason: 'sends queued, imported and restored changes' },
  { file: 'src/store/', reason: 'holds queued changes' },
  { file: 'src/test/', reason: 'only for tests' },
]
/** The same for single functions, with the file they have to be in. */
export const LEFT_OUT_FUNCTIONS = [
  { file: 'src/lib/ruleOrder.ts', name: 'subtreeToSetOps', reason: 'moves a rule with all it has' },
]

const RANGE = 'service dhcp-server shared-network-name * subnet * range *'
const ONLY_CUSTOM = 'only custom rulesets offer the action jump'
const NOT_FOR_RANGE = 'the fields are hidden for a range'
const LABELED_IPV6 = 'protocols bgp address-family ipv6-labeled-unicast network *'
const MULTICAST_IPV6 = 'protocols bgp address-family ipv6-multicast'
const OSPF_AREA = 'protocols ospf area *'
const OSPFV3_RANGE = 'protocols ospfv3 area * range *'
const NOT_LABELED_IPV6 = 'the routing service rejects it for labeled IPv6'

/** What is in the table of a form that several kinds of entries share, but has no
 * field for one of them. `*` stands for a name. Also hides what is below the path. */
export const HIDDEN = [
  { base: 'firewall ipv4 prerouting raw', path: 'default-jump-target', reason: ONLY_CUSTOM },
  { base: 'firewall ipv6 prerouting raw', path: 'default-jump-target', reason: ONLY_CUSTOM },
  ...[RANGE, `vrf name * ${RANGE}`].flatMap((base) => [
    { base, path: 'option bootfile-server', reason: NOT_FOR_RANGE },
    { base, path: 'option bootfile-name', reason: NOT_FOR_RANGE },
  ]),
  { base: LABELED_IPV6, path: 'backdoor', reason: NOT_LABELED_IPV6 },
  { base: `vrf name * ${LABELED_IPV6}`, path: 'backdoor', reason: NOT_LABELED_IPV6 },
  ...[MULTICAST_IPV6, `vrf name * ${MULTICAST_IPV6}`].map((base) => ({
    base,
    path: 'aggregate-address',
    reason: 'the routing service rejects it for multicast IPv6',
  })),
  ...[OSPF_AREA, `vrf name * ${OSPF_AREA}`].map((base) => ({
    base,
    path: 'area-type normal',
    reason: 'it is the default, and the form sets nothing for it',
  })),
  ...['protocols ospf', 'vrf name * protocols ospf'].map((base) => ({
    base,
    path: 'parameters opaque-lsa',
    reason: 'the page only reads and removes it, and sets `capability opaque`',
  })),
  ...[OSPFV3_RANGE, `vrf name * ${OSPFV3_RANGE}`].map((base) => ({
    base,
    path: 'advertise',
    reason: 'only its opposite has a field',
  })),
]

interface Node {
  type: string
  start: number
  end: number
  [key: string]: unknown
}

const isNode = (value: unknown): value is Node => typeof (value as Node | null)?.type === 'string'

function* nodesOf(node: Node, skip: (node: Node) => boolean): Generator<Node> {
  if (skip(node)) return
  yield node
  for (const child of Object.values(node).flat()) if (isNode(child)) yield* nodesOf(child, skip)
}

const isSet = (node: unknown) => isNode(node) && node.type === 'Literal' && node.value === 'set'
const nameOf = (node: Node) => (node.id as Node | null)?.name

/** How an object that can be a change has to be logged, if it can be one. */
function logger(node: Node): string | undefined {
  if (node.type !== 'ObjectExpression') return
  const properties = node.properties as Node[]
  const property = (name: string) => properties.find(({ key }) => isNode(key) && key.name === name)
  const op = property('op')
  if (!property('path') || !(op || properties.some(({ type }) => type === 'SpreadElement'))) return
  const value = op?.value as Node | undefined
  // A switch between setting and deleting: what it does depends on the test.
  const isSwitch = value?.type === 'ConditionalExpression' && (isSet(value.consequent) || isSet(value.alternate))
  return isSwitch ? '__formFields.canSet' : '__formFields.change'
}

/** Logs in the code of the forms which paths they can set, see setup.ts: the
 * whole table of each form, and each change that is made in another way. */
export const formFieldsHook = () => ({
  name: 'form-fields',
  // Without types and JSX, which the parser doesn't know.
  enforce: 'post' as const,
  // Not with the type of Vite: that would let the app use what only Node has.
  transform(this: { parse: (code: string) => unknown }, code: string, id: string) {
    const file = /\/(src\/[^?]+\.tsx?)$/.exec(id)?.[1]
    if (!file || /\.test\.tsx?$/.test(file) || LEFT_OUT.some((left) => file.startsWith(left.file))) return

    const names = LEFT_OUT_FUNCTIONS.filter((left) => left.file === file).map(({ name }) => name)
    const found = new Set<unknown>()
    const program = this.parse(code) as Node
    const nodes = [
      ...nodesOf(program, (node) => {
        const isLeftOut = node.type === 'FunctionDeclaration' && names.includes(nameOf(node) as string)
        if (isLeftOut) found.add(nameOf(node))
        return isLeftOut
      }),
    ]
    const missing = names.filter((name) => !found.has(name))
    if (missing.length > 0) throw new Error(`${file} has no function ${missing.join(', ')} anymore`)

    const inserts = nodes.flatMap((node) => {
      const log = logger(node)
      return log ? [{ at: node.start, text: `${log}(` }, { at: node.end, text: ')' }] : []
    })
    if (file === 'src/lib/configOps.ts') {
      const fieldOps = nodes.find((node) => node.type === 'FunctionDeclaration' && nameOf(node) === 'fieldOps')
      const [base, , , paths] = ((fieldOps?.params ?? []) as Node[]).map(({ name }) => name)
      if (base !== 'base' || paths !== 'paths') throw new Error(`${file} has no fieldOps(base, before, after, paths) anymore`)
      inserts.push({ at: (fieldOps!.body as Node).start + 1, text: '__formFields.table(base, paths);' })
    }
    if (inserts.length === 0) return

    const sorted = inserts.sort((a, b) => a.at - b.at)
    const parts = sorted.map(({ at, text }, i) => code.slice(sorted[i - 1]?.at ?? 0, at) + text)
    return { code: parts.join('') + code.slice(sorted.at(-1)!.at), map: null }
  },
})
