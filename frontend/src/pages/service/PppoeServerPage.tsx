import { AreaHelp } from '../../components/AreaLayout'
import AccelPppServer from '../../components/vpn/AccelPppServer'

export default function PppoeServerPage() {
  return (
    <>
      <AreaHelp text="For providers and dormitories, whose customers sign in to this router. To connect this router to the internet, use Interfaces > PPPoE." />
      <AccelPppServer kind="pppoe" />
    </>
  )
}
