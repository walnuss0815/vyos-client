import { Autocomplete, type AutocompleteProps } from '@mantine/core'
import { noExtensionInputProps } from '../lib/inputProtection'
import { LOCKED } from '../lib/lockedField'
import InfoTooltip from './InfoTooltip'

export interface SuggestFieldProps extends Omit<AutocompleteProps, 'data'> {
  value: string
  onChange: (value: string) => void
  /** See TextField. */
  locked?: boolean
  /** Unique values to choose from. Any other text can be typed too. */
  suggestions: string[]
  /** A short explanation behind an "i" icon in the field. */
  hint?: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** A TextField that suggests values while typing, also after a "!", which
 * VyOS reads as "everything but". */
export default function SuggestField({ hint, suggestions, hidden, locked, ...props }: SuggestFieldProps) {
  if (hidden) return null
  return (
    <Autocomplete
      {...noExtensionInputProps}
      data={props.value.startsWith('!') ? suggestions.map((name) => `!${name}`) : suggestions}
      {...(locked && LOCKED)}
      // The list would hide the error when a failed submit focuses the field.
      openOnFocus={false}
      rightSection={hint && <InfoTooltip text={hint} />}
      rightSectionPointerEvents="all"
      {...props}
    />
  )
}
