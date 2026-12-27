import { useVrfNames } from '../hooks/useVrfNames'
import SuggestField, { type SuggestFieldProps } from './SuggestField'

/** A field for a VRF. Loads the suggestions when it is shown. */
export default function VrfField(props: Omit<SuggestFieldProps, 'suggestions'>) {
  return <SuggestField label="VRF" placeholder="default" suggestions={useVrfNames()} {...props} />
}
