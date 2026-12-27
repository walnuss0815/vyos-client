import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import { plainFormat, type InterfaceValues } from '../../lib/interfaceConfigForm'
import { isEthernetInterface } from '../../lib/interfaceType'

const ETHERNET: InterfaceType<InterfaceValues> = {
  node: 'ethernet',
  kind: 'Ethernet port',
  format: plainFormat,
  isPort: isEthernetInterface,
}

export default function EthernetPage() {
  return <InterfaceCards type={ETHERNET} />
}
