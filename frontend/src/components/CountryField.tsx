import { MultiSelect, type MultiSelectProps } from '@mantine/core'
import { useRef } from 'react'
import { COUNTRIES, findCountries } from '../lib/countries'
import { noExtensionInputProps } from '../lib/inputProtection'
import InfoTooltip from './InfoTooltip'
import RemovablePill from './RemovablePill'

interface CountryFieldProps extends Pick<MultiSelectProps, 'label' | 'error'> {
  /** The codes of the countries, in lower case. */
  value: string[]
  onChange: (value: string[]) => void
  /** A short explanation behind an "i" icon in the field. */
  hint?: string
  /** For an option that the router lacks, see fieldOf. */
  hidden?: boolean
}

/** A field for countries, found by name or code. */
export default function CountryField({ hint, value: countries, hidden, ...props }: CountryFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  if (hidden) return null

  return (
    <MultiSelect
      {...noExtensionInputProps}
      ref={input}
      data={COUNTRIES}
      searchable
      filter={({ search }) => findCountries(search)}
      selectFirstOptionOnChange
      // Like SuggestField.
      openOnFocus={false}
      nothingFoundMessage="No such country"
      placeholder={countries.length === 0 ? 'any' : undefined}
      value={countries}
      renderPill={({ option, onRemove, disabled }) => (
        <RemovablePill text={option.label} input={input} onRemove={onRemove} disabled={disabled} />
      )}
      rightSection={hint && <InfoTooltip text={hint} />}
      rightSectionPointerEvents="all"
      {...props}
    />
  )
}
