import { useInterfaceNames } from '../hooks/useInterfaceNames'
import SuggestField, { type SuggestFieldProps } from './SuggestField'

/** A field for an interface. Loads the suggestions when it is shown. */
export default function InterfaceField(props: Omit<SuggestFieldProps, 'suggestions'>) {
  return <SuggestField suggestions={useInterfaceNames()} {...props} />
}
