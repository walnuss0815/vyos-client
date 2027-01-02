import { useBfdProfiles } from '../../hooks/useBfdProfiles'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import SuggestField from '../SuggestField'

interface BfdProfileFieldProps {
  value: string
  onChange: (profile: string) => void
  placeholder?: string
}

/** The BFD profile that a route or a neighbor uses. */
export default function BfdProfileField({ value, onChange, placeholder = 'default settings' }: BfdProfileFieldProps) {
  const { loaded } = useQueuedConfig('protocols')
  const profiles = useBfdProfiles()
  const name = value.trim()

  return (
    <SuggestField
      label="BFD profile"
      placeholder={placeholder}
      suggestions={profiles}
      value={value}
      onChange={onChange}
      hint="How fast BFD notices a loss, without a profile after about a second. Add profiles on the BFD page."
      description={
        loaded && name && !profiles.includes(name)
          ? `There is no profile ${name}, so the default settings apply. Add it on the BFD page, or choose another one.`
          : undefined
      }
      inputWrapperOrder={['label', 'input', 'description', 'error']}
    />
  )
}
