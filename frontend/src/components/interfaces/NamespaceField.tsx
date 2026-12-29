import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { childEntries } from '../../lib/configTree'
import { missingError } from '../../lib/formFields'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'

interface NamespaceFieldProps {
  name: string
  value: string
  /** The namespace on the router, if VyOS can't take the interface out of it. */
  before?: string
  onChange: (namespace: string) => void
  hint: string
}

/** The network namespace of an interface. */
export default function NamespaceField({ name, value, before, onChange, hint }: NamespaceFieldProps) {
  const { node, data } = useQueuedConfig('netns')
  const { names } = node((netns) => ({ names: childEntries(netns, 'name').map(([name]) => name) }), ['netns'])
  const namespace = value.trim()

  return (
    <OptionalFieldset legend="Network namespace" empty={!namespace}>
      <SuggestField
        label="Namespace"
        placeholder="none"
        suggestions={names}
        value={value}
        onChange={onChange}
        error={
          before !== undefined && before !== namespace
            ? `VyOS can't take ${name} out of ${before} again. Delete it, commit, and add it again.`
            : data && missingError(namespace, names, 'namespace')
        }
        hint={hint}
      />
    </OptionalFieldset>
  )
}
