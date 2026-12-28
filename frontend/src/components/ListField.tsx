import { Pill, TagsInput, type TagsInputProps } from '@mantine/core'
import { useRef, useState } from 'react'
import { noExtensionInputProps } from '../lib/inputProtection'
import InfoTooltip from './InfoTooltip'

export interface ListFieldProps
  extends Pick<TagsInputProps, 'label' | 'placeholder' | 'required' | 'disabled' | 'error' | 'className'> {
  'data-autofocus'?: true
  value: string[]
  onChange: (value: string[]) => void
  /** Values to choose from. Any other text can be typed too. */
  suggestions?: string[]
  /** What is wrong with one of the values, if anything. */
  check?: (value: string) => string | undefined
  /** Values can contain commas, so that only Enter adds one. */
  commas?: boolean
  /** A short explanation behind an "i" icon in the field. */
  hint?: string
}

/** A form field for several values, such as DNS servers. Enter, a comma and
 * leaving the field add what was typed, so nothing typed gets lost. */
export default function ListField({
  value: values,
  onChange,
  suggestions,
  check,
  error,
  hint,
  commas,
  placeholder,
  ...props
}: ListFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const invalid = values.find((value) => check?.(value))

  return (
    <TagsInput
      {...noExtensionInputProps}
      ref={input}
      value={values}
      onChange={(next) => onChange(next.map((value) => value.trim()).filter(Boolean))}
      data={suggestions}
      // Opens like SuggestField: on focus, the suggestions would hide the error
      // when a failed submit focuses the field.
      openOnFocus={false}
      dropdownOpened={open}
      onDropdownOpen={() => setOpen(true)}
      onDropdownClose={() => setOpen(false)}
      onSearchChange={(text) => setOpen(text !== '')}
      onClick={() => setOpen(true)}
      isDuplicate={(value, current) => current.includes(value.trim())}
      splitChars={commas ? ['\n'] : [',', '\n']}
      onKeyDown={(e) => {
        // TagsInput leaves Enter to the form when there is nothing to add.
        if (e.key === 'Enter' && !e.currentTarget.value.trim()) e.preventDefault()
      }}
      renderPill={({ value, onRemove, disabled }) => (
        <Pill
          withRemoveButton={!disabled}
          onRemove={onRemove}
          fz="xs"
          bg="var(--mantine-color-gray-light)"
          c={value && check?.(value) ? 'var(--mantine-color-error)' : undefined}
          removeButtonProps={{
            tabIndex: 0,
            'aria-hidden': false,
            'aria-label': `Remove ${value}`,
            // With the keyboard, the focus would be lost with the button.
            onClick: (e) => e.detail === 0 && input.current?.focus(),
          }}
        >
          {value}
        </Pill>
      )}
      error={invalid ? `${invalid}: ${check?.(invalid)}` : error}
      placeholder={values.length === 0 ? placeholder : undefined}
      rightSection={hint && <InfoTooltip text={hint} />}
      rightSectionPointerEvents="all"
      {...props}
    />
  )
}
