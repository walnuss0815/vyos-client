import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useSrv6Locators } from '../../hooks/useSrv6Locators'
import { missingError } from '../../lib/formFields'
import SuggestField from '../SuggestField'

const NOTE = 'Add locators on the Segment Routing page. The router and all VRFs share them.'

interface LocatorFieldProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  hint?: string
}

/** The SRv6 locator that a routing protocol uses. All VRFs share those of the
 * router. */
export default function LocatorField({ value, placeholder = 'none', hint, ...props }: LocatorFieldProps) {
  const { loaded } = useQueuedConfig('protocols')
  const locators = useSrv6Locators()
  const name = value.trim()
  const missing = loaded && missingError(name, locators, 'locator')

  return (
    <SuggestField
      label="Locator"
      placeholder={placeholder}
      suggestions={locators}
      value={value}
      error={name && !/^[-\w]+$/.test(name) && 'Use only letters, digits, - and _.'}
      description={missing && `${missing} VyOS accepts that, but until there is one, there are no segments.`}
      inputWrapperOrder={['label', 'input', 'description', 'error']}
      hint={hint ? `${hint} ${NOTE}` : NOTE}
      {...props}
    />
  )
}
