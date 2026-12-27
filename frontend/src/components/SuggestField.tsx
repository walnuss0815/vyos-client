import { Autocomplete, type AutocompleteProps } from '@mantine/core'
import { noExtensionInputProps } from '../lib/inputProtection'
import InfoTooltip from './InfoTooltip'

export interface SuggestFieldProps extends Omit<AutocompleteProps, 'data'> {
  value: string
  onChange: (value: string) => void
  /** Unique values to choose from. Any other text can be typed too. */
  suggestions: string[]
  /** A short explanation behind an "i" icon in the field. */
  hint?: string
}

/** A TextField that suggests values while typing, also after a "!", which
 * VyOS reads as "everything but". */
export default function SuggestField({ hint, suggestions, ...props }: SuggestFieldProps) {
  return (
    <Autocomplete
      {...noExtensionInputProps}
      data={props.value.startsWith('!') ? suggestions.map((name) => `!${name}`) : suggestions}
      // The list would hide the error when a failed submit focuses the field.
      openOnFocus={false}
      rightSection={hint && <InfoTooltip text={hint} />}
      rightSectionPointerEvents="all"
      {...props}
    />
  )
}
