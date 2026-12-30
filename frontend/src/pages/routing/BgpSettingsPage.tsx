import BgpSettingsForm from '../../components/bgp/BgpSettingsForm'
import { useBgp, useBgpRoot } from '../../hooks/useBgp'
import { bgpPath } from '../../lib/bgpForm'
import { parseBgpSettings } from '../../lib/bgpSettingsForm'

export default function BgpSettingsPage() {
  const root = useBgpRoot()
  const { node, peerGroups } = useBgp(root)

  return (
    <BgpSettingsForm
      root={root}
      settings={node(parseBgpSettings, bgpPath(root))}
      peerGroups={peerGroups}
    />
  )
}
