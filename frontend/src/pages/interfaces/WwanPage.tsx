import { Alert, Text } from '@mantine/core'
import { AreaHelp } from '../../components/AreaLayout'
import CheckField from '../../components/CheckField'
import CommonOptions from '../../components/interfaces/CommonOptions'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import LoginFields from '../../components/interfaces/LoginFields'
import { typeFields } from '../../components/interfaces/typeFields'
import VirtualInterfaces, { type VirtualInterfaceType } from '../../components/interfaces/VirtualInterfaces'
import OptionalFieldset from '../../components/OptionalFieldset'
import TextField from '../../components/TextField'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useLiveState } from '../../hooks/useLiveState'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { childEntries, isFlagPresent } from '../../lib/configTree'
import { dhcpDefaultRoute } from '../../lib/interfaceOptions'
import { interfacePath } from '../../lib/interfaceParse'
import { getModems } from '../../lib/vyosApi'
import { wwanFormat, type WwanValues } from '../../lib/wwanForm'

type Props = TypeFieldsProps<WwanValues>

const WWAN: VirtualInterfaceType<WwanValues> = {
  node: 'wwan',
  kind: 'mobile connection',
  prefix: 'wwan',
  format: wwanFormat,
  Fields: WwanFields,
  Options: WwanOptions,
  without: ['mac'],
  addressHint: 'Keep dhcp to get an address from the provider. Add dhcpv6 for IPv6.',
  defaultMtu: '1430',
  mtuHint: () => 'The size of the largest packet in bytes, up to 1500.',
  checkMtu: ({ mtu }) => (Number(mtu) > 1500 ? 'Enter a number from 68 to 1500.' : undefined),
  defaultRoute: dhcpDefaultRoute,
}

export default function WwanPage() {
  const { data } = useQueuedConfig('interfaces')
  const isUsed = childEntries(data?.data, 'wwan').some(([, node]) => !isFlagPresent(node, 'disable'))
  const { data: live } = useLiveState({ queryKey: ['modems'], queryFn: getModems, enabled: isUsed })
  const modemOf = (name: string) => live?.modems.find((modem) => modem.interface === name)

  return (
    <>
      <AreaHelp text="Internet over a mobile modem in the router, such as LTE or 5G. A modem that is a router of its own shows up as an Ethernet port instead." />
      <VirtualInterfaces
        type={WWAN}
        columns={[
          {
            label: 'APN',
            help: 'Below it the reception of the modem: technology, signal and operator.',
            render: ({ name, apn }) => {
              const { technology, signal, operator } = modemOf(name) ?? {}
              const reception = [technology?.toUpperCase(), signal, operator].filter(Boolean).join(', ')
              return (
                <>
                  {apn}
                  {reception && (
                    <Text span inherit c="dimmed" ff="text" className="block">
                      {reception}
                    </Text>
                  )}
                </>
              )
            },
            mono: true,
          },
        ]}
        describeState={(_, __, { addresses }) =>
          addresses.some(({ scope }) => scope === 'global')
            ? { label: 'Connected', color: 'green' }
            : { label: 'Not connected', color: 'red' }
        }
        missingState={{ label: 'No modem', color: 'red' }}
      />
    </>
  )
}

function WwanFields(props: Props) {
  const { name, values, update, submitted } = props
  const live = useInterfaces()
  const isMissing = !!live.data && !live.data.some((iface) => iface.name === name)
  const field = typeFields(props, {}, { apn: values.apn.trim() ? undefined : 'Enter the APN.' })
  return (
    <>
      {isMissing && /^wwan\d+$/.test(name) && (
        <Alert color="yellow" py="xs">
          The router has no modem {name} at the moment. VyOS then searches for it for a minute, and the commit can end with
          an error although the settings are saved.
        </Alert>
      )}
      <TextField
        label="Access point (APN)"
        required
        placeholder="internet"
        {...field('apn')}
        hint="From your provider. Many also have a list of them on their website."
      />
      <LoginFields
        values={values}
        update={update}
        submitted={submitted}
        path={interfacePath('wwan', name)}
        usernameHint="Only if your provider gave you one. Most don't need it."
      />
    </>
  )
}

function WwanOptions(props: Props) {
  const field = typeFields(props)
  return (
    <>
      <CommonOptions {...props} />
      <OptionalFieldset legend="Connecting" empty={!props.values.onDemand}>
        <CheckField
          label="Connect only when needed"
          {...field('onDemand')}
          hint="VyOS stores this, but the current versions always connect."
        />
      </OptionalFieldset>
    </>
  )
}
