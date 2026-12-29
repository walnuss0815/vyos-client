import { Text } from '@mantine/core'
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
    <>
      <Text size="sm" mb="md">
        Bonds, bridges and tunnels under Interfaces can&apos;t use the cards of VPP. These here can, and only these.
        Addresses and VLANs of the cards themselves stay under Interfaces › Ethernet.
      </Text>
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
    </>
  )
}
