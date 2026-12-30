import { Text } from '@mantine/core'
import CommitProblems from '../../components/CommitProblems'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import DhcpClientFields from '../../components/interfaces/DhcpClientFields'
import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import NamespaceField from '../../components/interfaces/NamespaceField'
import { typeFields } from '../../components/interfaces/typeFields'
import SuggestField from '../../components/SuggestField'
import TextField from '../../components/TextField'
import { useOtherInterfaces } from '../../hooks/useOtherInterfaces'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { asString, child } from '../../lib/configTree'
import { descriptionError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import { interfaceNode, nextInterfaceName } from '../../lib/interfaceParse'
import {
  blankNamespace,
  cableProblems,
  namespaceNameError,
  namespaceUsers,
  namespacePath,
  namespaceToOps,
  parseNamespaces,
  peerError,
  virtualEthernetFormat,
  type VirtualEthernetValues,
} from '../../lib/virtualEthernetForm'

type Props = TypeFieldsProps<VirtualEthernetValues>

const VIRTUAL_ETHERNET: InterfaceType<VirtualEthernetValues> = {
  node: 'virtual-ethernet',
  kind: 'virtual Ethernet interface',
  prefix: 'veth',
  format: virtualEthernetFormat,
  describe: ({ peer, namespace }) => [peer && `connected to ${peer}`, namespace && `namespace ${namespace}`],
  Fields: VirtualEthernetFields,
  Options: VirtualEthernetOptions,
  without: ['mac'],
  vlanProblem: ({ namespace }) =>
    namespace ? `VyOS can't add VLANs to an interface in a network namespace, and the commit fails.` : undefined,
}

export default function VirtualEthernetPage() {
  const { others: ends } = useOtherInterfaces('virtual-ethernet', virtualEthernetFormat, '')
  return (
    <>
      <Text size="sm" mb="md">
        Two virtual Ethernet interfaces are the ends of a cable inside of the router. Put one end into another VRF or
        network namespace to connect the two.
      </Text>
      <CommitProblems problems={cableProblems(ends)} />
      <div className="mb-6">
        <InterfaceCards type={VIRTUAL_ETHERNET} />
      </div>
      <Namespaces />
    </>
  )
}

function VirtualEthernetFields(props: Props) {
  const { name, values } = props
  const { others } = useOtherInterfaces('virtual-ethernet', virtualEthernetFormat, name)
  const free = others.filter(({ peer }) => !peer || peer === name).map((other) => other.name)
  const next = nextInterfaceName('veth', [...others, { name }])
  const field = typeFields(
    props,
    { peer: peerError(values.peer, name, others) },
    { peer: values.peer.trim() ? undefined : 'Enter the other end.' },
  )
  return (
    <SuggestField
      label="Other end"
      required
      placeholder={next}
      suggestions={[...free, next]}
      {...field('peer')}
      hint="Is added too if it doesn't exist yet. Then edit it to give it an address, and a VRF or namespace."
    />
  )
}

function VirtualEthernetOptions(props: Props) {
  const { name, values, update, submitted, hasField } = props
  const { committed } = useOtherInterfaces('virtual-ethernet', virtualEthernetFormat, name)
  const before = asString(child(interfaceNode(name, committed), 'netns'))
  return (
    <>
      <DhcpClientFields values={values} update={update} hasField={hasField} submitted={submitted} />
      <NamespaceField
        name={name}
        value={values.namespace}
        before={before}
        onChange={(namespace) => update({ namespace })}
        hint="Moves this end into a separate network stack, where the rest of the router can't use it. Use the end with the lower number: otherwise VyOS can only delete the two together with the namespace."
      />
    </>
  )
}

/** Only useful together with the ends of a cable. */
function Namespaces() {
  const { rows } = useQueuedConfig('netns')
  const { tree } = useQueuedConfig('interfaces').node((tree) => ({ tree }), ['interfaces'])
  const namespaces = rows(parseNamespaces, ({ name }) => namespacePath(name))
  return (
    <EntryList
      title="Network namespaces"
      help="A namespace is a separate network stack, for programs that you start in it on the command line. To only separate networks, a VRF is simpler."
      noun="network namespace"
      rows={namespaces}
      path={namespacePath}
      columns={[
        { label: 'Name', render: ({ name }) => name, mono: true },
        { label: 'Description', render: ({ description }) => description },
      ]}
      warning={({ name }) => {
        const users = namespaceUsers(name, tree)
        return users.length > 0 ? `Still used by ${users.join(', ')}. VyOS only deletes it together with them.` : undefined
      }}
      form={(entry, onClose) => (
        <EntryDrawer
          noun="network namespace"
          entry={entry}
          blank={blankNamespace}
          rows={namespaces}
          toOps={namespaceToOps}
          checkName={namespaceNameError}
          onClose={onClose}
        >
          {(form) => (
            <TextField
              label="Description"
              {...fieldOf(form)('description')}
              error={descriptionError(form.values.description)}
            />
          )}
        </EntryDrawer>
      )}
    />
  )
}
