import type { InterfaceOptions } from '../../lib/interfaceOptions'
import type { TypeFieldsProps } from './InterfaceForm'

/** The props of the fields that a type of interfaces has of its own. `missing`
 * are the errors of empty fields, which only show after the first attempt to
 * submit. */
export function typeFields<V extends InterfaceOptions>(
  { values, update, submitted, hasField }: TypeFieldsProps<V>,
  errors: Partial<Record<keyof V, string>> = {},
  missing: Partial<Record<keyof V, string>> = {},
) {
  return <K extends keyof V>(key: K) => ({
    value: values[key],
    onChange: (value: V[K]) => update({ [key]: value } as unknown as Partial<V>),
    error: errors[key] ?? (submitted ? missing[key] : undefined),
    ...(!hasField(values, key) && { hidden: true }),
  })
}
