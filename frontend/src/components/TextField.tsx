import { TextInput, type TextInputProps } from '@mantine/core'
import { noExtensionInputProps } from '../lib/inputProtection'
import InfoTooltip from './InfoTooltip'

export interface TextFieldProps extends Omit<TextInputProps, 'onChange'> {
  value: string
  onChange: (value: string) => void
  /** A short explanation behind an "i" icon in the field. */
  hint?: string
}

/** A text field of a form. Not for logins, see inputProtection.ts. */
export default function TextField({ hint, onChange, ...props }: TextFieldProps) {
  return (
    <TextInput
      {...noExtensionInputProps}
      rightSection={hint && <InfoTooltip text={hint} />}
      rightSectionPointerEvents="all"
      onChange={(e) => onChange(e.target.value)}
      {...props}
    />
  )
}
