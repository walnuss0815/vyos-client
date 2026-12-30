import OspfProcess from '../../components/ospf/OspfProcess'
import VrfScope from '../../components/routing/VrfScope'

export default function OSPFv3Page() {
  return <VrfScope>{(base, vrf) => <OspfProcess version="ospfv3" base={base} vrf={vrf} />}</VrfScope>
}
