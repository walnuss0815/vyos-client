import { usePolicyNames } from '../hooks/usePolicyNames'
import { useQueuedConfig } from '../hooks/useQueuedConfig'
import type { PolicyNode } from '../lib/policyParse'
import SuggestField, { type SuggestFieldProps } from './SuggestField'

const NOUNS: Partial<Record<PolicyNode, string>> = {
  'route-map': 'route map',
  'prefix-list': 'IPv4 prefix list',
  'prefix-list6': 'IPv6 prefix list',
  'as-path-list': 'AS path list',
  'access-list': 'IPv4 access list',
  'access-list6': 'IPv6 access list',
}

interface PolicyNameFieldProps extends Omit<SuggestFieldProps, 'suggestions'> {
  node: PolicyNode
  /** What happens without the list or route map, if VyOS accepts that. By
   * default, it rejects the commit. */
  ifMissing?: string
}

/** A field for the name of a list or route map. Suggests those that exist and
 * says if there is none with the name. */
export default function PolicyNameField({ node, ifMissing, error, ...props }: PolicyNameFieldProps) {
  const { loaded } = useQueuedConfig('policy')
  const names = usePolicyNames()(node)
  const name = props.value.trim()
  const missing = loaded && name && !names.includes(name) ? `There is no ${NOUNS[node] ?? 'list'} ${name}.` : undefined

  return (
    <SuggestField
      placeholder="none"
      suggestions={names}
      error={error || (!ifMissing && missing)}
      description={ifMissing && missing && `${missing} ${ifMissing}`}
      inputWrapperOrder={['label', 'input', 'description', 'error']}
      {...props}
    />
  )
}
