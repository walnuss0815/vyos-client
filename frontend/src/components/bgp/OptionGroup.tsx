import { Stack } from '@mantine/core'
import type { ReactNode } from 'react'
import OptionalFieldset from '../OptionalFieldset'

interface OptionGroupProps<V> {
  legend: string
  /** See Fieldset. */
  help?: string
  values: V
  /** The fields in the group. */
  keys: (keyof V)[]
  /** The values of the peer group, if the neighbor is in one. */
  group?: V
  children: ReactNode
}

/** A group of rare options, folded unless one of them is set. */
export default function OptionGroup<V>({ legend, help, values, keys, group, children }: OptionGroupProps<V>) {
  return (
    <OptionalFieldset
      legend={legend}
      help={help}
      empty={!hasAny(values, keys)}
      folded={group && hasAny(group, keys) ? 'Set in the peer group' : undefined}
    >
      <Stack gap="xs">{children}</Stack>
    </OptionalFieldset>
  )
}

const hasAny = <V,>(values: V, keys: (keyof V)[]) =>
  keys.some((key) => {
    const value = values[key]
    return Array.isArray(value) ? value.length > 0 : !!value
  })
