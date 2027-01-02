import { AreaHelp } from '../../components/AreaLayout'
import { MacsecFields, MacsecOptions } from '../../components/interfaces/MacsecFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import { dhcpDefaultRoute } from '../../lib/interfaceOptions'
import { macsecFormat, macsecMtuError, type MacsecValues } from '../../lib/macsecForm'

const MACSEC: VirtualInterfaceType<MacsecValues> = {
  node: 'macsec',
  kind: 'MACsec interface',
  prefix: 'macsec',
  format: macsecFormat,
  Fields: MacsecFields,
  Options: MacsecOptions,
  without: ['mac'],
  addressHint: 'Addresses with a prefix length. They belong here and not to the interface below, whose own addresses stay unencrypted.',
  defaultMtu: '1460',
  mtuHint: () => 'The size of the largest packet in bytes, at least 40 less than that of the interface below.',
  checkMtu: macsecMtuError,
  defaultRoute: dhcpDefaultRoute,
}

export default function MacsecPage() {
  return (
    <>
      <AreaHelp text="Encrypts everything on one cable or in one LAN, such as between this router and a switch. It doesn't work across other routers." />
      <VirtualInterfaces
        type={MACSEC}
        stateHelp="With MKA, up means that another device has the same key. With fixed keys, it only means that this side is ready."
        columns={[
          { label: 'On', render: ({ sourceInterface }) => sourceInterface, mono: true },
          {
            label: 'Protection',
            render: ({ encrypt, keys }) =>
              encrypt ? `Encrypted, ${keys === 'mka' ? 'MKA' : 'fixed keys'}` : 'Not encrypted',
          },
        ]}
        // Only with MKA, it is down until the other side has the same key.
        describeState={({ encrypt, keys }, up) => ({
          label: up ? 'Up' : 'Down',
          color: up ? (encrypt && keys === 'mka' ? 'green' : 'gray') : 'red',
        })}
      />
    </>
  )
}
