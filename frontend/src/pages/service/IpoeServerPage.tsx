import { AreaHelp } from '../../components/AreaLayout'
import AccelPppServer from '../../components/vpn/AccelPppServer'

export default function IpoeServerPage() {
  return (
    <>
      <AreaHelp text="For providers and dormitories, whose customers are connected as soon as they plug in a device. For the devices at home, the DHCP server is enough." />
      <AccelPppServer kind="ipoe" />
    </>
  )
}
