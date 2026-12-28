import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import { plainFormat } from '../../lib/interfaceConfigForm'
import type { InterfaceOptions } from '../../lib/interfaceOptions'
import { isEthernetInterface } from '../../lib/interfaceType'

const ETHERNET: InterfaceType<InterfaceOptions> = {
  node: 'ethernet',
  kind: 'Ethernet port',
  format: plainFormat,
  isPort: isEthernetInterface,
}

export default function EthernetPage() {
  return <InterfaceCards type={ETHERNET} />
}
