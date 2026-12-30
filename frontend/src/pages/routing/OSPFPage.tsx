import OspfProcess from '../../components/ospf/OspfProcess'
import VrfScope from '../../components/routing/VrfScope'

export default function OSPFPage() {
  return <VrfScope>{(base, vrf) => <OspfProcess version="ospf" base={base} vrf={vrf} />}</VrfScope>
}
