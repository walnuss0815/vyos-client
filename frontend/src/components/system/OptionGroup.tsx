import { Alert, SimpleGrid, Stack } from '@mantine/core'
import type { ReactNode } from 'react'
import OptionalFieldset from '../OptionalFieldset'

interface OptionGroupProps {
  legend: string
  /** See Fieldset. */
  help?: string
  /** The values of its fields. */
  values: OptionValue[]
  /** For options that only work after a restart: what to say once one of the `values`
   * differs from `saved`, the same fields before. */
  restart?: { text: string; saved: OptionValue[] }
  children: ReactNode
}

type OptionValue = string | boolean | object[] | string[]

/** A group of rare options in a long form, folded while none of them is set. */
export function OptionGroup({ legend, help, values, restart, children }: OptionGroupProps) {
  const isEmpty = values.every((value) => (Array.isArray(value) ? value.length === 0 : !value))
  return (
    <OptionalFieldset legend={legend} help={help} empty={isEmpty}>
      <Stack gap="xs">
        {restart && JSON.stringify(restart.saved) !== JSON.stringify(values) && <Risk>{restart.text}</Risk>}
        {children}
      </Stack>
    </OptionalFieldset>
  )
}

export const Columns = ({ children }: { children: ReactNode }) => (
  <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
    {children}
  </SimpleGrid>
)

/** A warning about an option. With `danger`, it can cost the user access or data. */
export const Risk = ({ danger, children }: { danger?: boolean; children: ReactNode }) => (
  <Alert color={danger ? 'red' : 'yellow'} py="xs">
    {children}
  </Alert>
)
