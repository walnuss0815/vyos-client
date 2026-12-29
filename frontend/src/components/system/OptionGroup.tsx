import { Alert, SimpleGrid, Stack } from '@mantine/core'
import type { ReactNode } from 'react'
import OptionalFieldset from '../OptionalFieldset'

interface OptionGroupProps {
  legend: string
  /** The values of its fields. */
  values: (string | boolean | object[] | string[])[]
  children: ReactNode
}

/** A group of rare options in a long form, folded while none of them is set. */
export function OptionGroup({ legend, values, children }: OptionGroupProps) {
  const isEmpty = values.every((value) => (Array.isArray(value) ? value.length === 0 : !value))
  return (
    <OptionalFieldset legend={legend} empty={isEmpty}>
      <Stack gap="xs">{children}</Stack>
    </OptionalFieldset>
  )
}

export const Columns = ({ children }: { children: ReactNode }) => (
  <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
    {children}
  </SimpleGrid>
)

export const Risk = ({ children }: { children: ReactNode }) => (
  <Alert color="yellow" py="xs">
    {children}
  </Alert>
)
