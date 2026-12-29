import type { InterfaceOptions } from '../../lib/interfaceOptions'
import DhcpClientFields from './DhcpClientFields'
import type { TypeFieldsProps } from './InterfaceForm'
import InterfaceOptionFields from './InterfaceOptionFields'

/** The less common fields of every interface that can use DHCP. */
export default function CommonOptions({ name, values, update, submitted }: TypeFieldsProps<InterfaceOptions>) {
  return (
    <>
      <DhcpClientFields values={values} update={update} submitted={submitted} />
      <InterfaceOptionFields name={name} values={values} update={update} />
    </>
  )
}
