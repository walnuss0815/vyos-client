import { Textarea, type TextareaProps } from '@mantine/core'
import { noExtensionInputProps } from '../../lib/inputProtection'

interface PemFieldProps extends Omit<TextareaProps, 'value' | 'onChange'> {
  value: string
  onChange: (value: string) => void
}

/** A form field for a certificate or another public PEM text. For a private
 * key, use PrivateKeyFields. */
export default function PemField({ onChange, ...props }: PemFieldProps) {
  return (
    <Textarea
      {...noExtensionInputProps}
      size="xs"
      rows={5}
      spellCheck={false}
      placeholder="With or without the BEGIN and END lines"
      styles={{ input: { fontFamily: 'var(--font-mono)' } }}
      onChange={(e) => onChange(e.target.value)}
      {...props}
    />
  )
}
