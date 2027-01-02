import { TextInput, type TextInputProps } from '@mantine/core'
import { noExtensionInputProps } from '../lib/inputProtection'
import { LOCKED } from '../lib/lockedField'
import InfoTooltip from './InfoTooltip'

export interface TextFieldProps extends Omit<TextInputProps, 'onChange'> {
  value: string
  onChange: (value: string) => void
  /** For the name of what exists already: it can only be read. */
  locked?: boolean
  /** A short explanation behind an "i" icon in the field. */
  hint?: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** A text field of a form. Not for logins, see inputProtection.ts. */
export default function TextField({ hint, onChange, hidden, locked, ...props }: TextFieldProps) {
  if (hidden) return null
  return (
    <TextInput
      {...noExtensionInputProps}
      rightSection={hint && <InfoTooltip text={hint} />}
      rightSectionPointerEvents="all"
      {...(locked && LOCKED)}
      onChange={(e) => onChange(e.target.value)}
      {...props}
    />
  )
}
