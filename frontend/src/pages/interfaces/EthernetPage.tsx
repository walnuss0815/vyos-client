import EthernetOptions from '../../components/interfaces/EthernetOptions'
import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import { ethernetFormat, fixedSpeed, speedLabel, type EthernetValues } from '../../lib/ethernetForm'
import { isEthernetInterface } from '../../lib/interfaceType'

const ETHERNET: InterfaceType<EthernetValues> = {
  node: 'ethernet',
  kind: 'Ethernet port',
  format: ethernetFormat,
  describe: (port) => [fixedSpeed(port) && `${speedLabel(fixedSpeed(port))} fixed`],
  Options: EthernetOptions,
  isPort: isEthernetInterface,
}

export default function EthernetPage() {
  return <InterfaceCards type={ETHERNET} />
}
