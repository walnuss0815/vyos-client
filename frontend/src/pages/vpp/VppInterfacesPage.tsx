import Section from '../../components/Section'
import UsageList from '../../components/UsageList'
import { useVpp } from '../../hooks/useVpp'
import { child, childEntries } from '../../lib/configTree'
import { countOf } from '../../lib/countOf'
import { VPP_INTERFACE_PAGES } from '../areaTabs'

/** The types of interfaces inside VPP, and which of them are used. */
export default function VppInterfacesPage() {
  const { trees } = useVpp()
  const countIn = (to: string) => childEntries(child(trees.interfaces, 'vpp'), to.split('/').at(-1)!).length

  return (
    <Section
      title="Types"
      help="Only these can use the cards of VPP, not the bonds, bridges and tunnels under Interfaces. Addresses and VLANs of the cards are under Interfaces > Ethernet."
    >
      <UsageList
        kind="Type"
        rows={VPP_INTERFACE_PAGES.map(({ to, title }) => ({
          name: title,
          to,
          state: { enabled: countIn(to) > 0 },
          entries: countOf(countIn(to), 'interface'),
        }))}
        words={{ on: 'In use', off: 'Not used' }}
      />
    </Section>
  )
}
