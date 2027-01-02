import { Fieldset as MantineFieldset, type FieldsetProps as MantineFieldsetProps } from '@mantine/core'
import { useId } from 'react'
import { isAllHidden } from '../lib/isAllHidden'
import InfoTooltip from './InfoTooltip'

interface FieldsetProps extends MantineFieldsetProps {
  /** A short explanation of the whole group, behind an "i" icon next to the legend. */
  help?: string
}

/** A group of fields. Without any field that the router has, it isn't there. */
export default function Fieldset({ help, legend, ...props }: FieldsetProps) {
  const id = useId()
  if (isAllHidden(props.children)) return null
  if (!help) return <MantineFieldset legend={legend} {...props} />
  return (
    <MantineFieldset
      // The text of the icon isn't part of the name.
      aria-labelledby={id}
      legend={
        <span className="flex items-center gap-1.5">
          <span id={id}>{legend}</span>
          <InfoTooltip text={help} />
        </span>
      }
      {...props}
    />
  )
}
