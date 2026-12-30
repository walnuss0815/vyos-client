import { Fieldset as MantineFieldset, type FieldsetProps } from '@mantine/core'
import { isAllHidden } from '../lib/isAllHidden'

/** A group of fields. Without any field that the router has, it isn't there. */
export default function Fieldset(props: FieldsetProps) {
  return isAllHidden(props.children) ? null : <MantineFieldset {...props} />
}
