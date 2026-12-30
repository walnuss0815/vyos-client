import { Fieldset, Text, UnstyledButton } from '@mantine/core'
import IconChevronRight from '@tabler/icons-react/icons/IconChevronRight'
import { useState, type ReactNode } from 'react'
import { isAllHidden } from '../lib/isAllHidden'

interface OptionalFieldsetProps {
  legend: string
  /** Whether none of the fields has a value. */
  empty: boolean
  /** Shown instead of "Not set" while it is folded. */
  folded?: ReactNode
  children: ReactNode
}

/** A group of fields that starts folded if it is empty. It can only be
 * folded while it is empty, so it never hides a value or an error. Without any
 * field that the router has, it isn't there. */
export default function OptionalFieldset({ legend, empty, folded = 'Not set', children }: OptionalFieldsetProps) {
  const [open, setOpen] = useState(!empty)
  if (isAllHidden(children)) return null

  return (
    <Fieldset
      legend={
        empty ? (
          <UnstyledButton
            fz="inherit"
            fw="inherit"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="flex items-center gap-1"
          >
            {legend}
            <IconChevronRight aria-hidden size={14} className={open ? 'rotate-90' : ''} />
          </UnstyledButton>
        ) : (
          legend
        )
      }
    >
      {open ? (
        children
      ) : (
        <Text size="xs" c="dimmed">
          {folded}
        </Text>
      )}
    </Fieldset>
  )
}
