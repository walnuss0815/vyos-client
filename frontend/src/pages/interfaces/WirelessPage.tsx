import { Alert, Badge } from '@mantine/core'
import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { AreaHelp } from '../../components/AreaLayout'
import CommitProblems from '../../components/CommitProblems'
import DataTable, { type Column } from '../../components/DataTable'
import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import { WirelessFields, WirelessOptions } from '../../components/interfaces/WirelessFields'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import MacAddress from '../../components/MacAddress'
import Section from '../../components/Section'
import SelectField from '../../components/SelectField'
import SettingsForm from '../../components/SettingsForm'
import { useInterfaces } from '../../hooks/useInterfaces'
import { useLiveState } from '../../hooks/useLiveState'
import { usePasswordLeaf } from '../../hooks/usePasswordLeaf'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { fieldOps } from '../../lib/configOps'
import { formatBytes } from '../../lib/formatBytes'
import { keptEntries } from '../../lib/formFields'
import { parseInterfaces } from '../../lib/interfaceParse'
import { getWirelessDevices, type WirelessDevice } from '../../lib/vyosApi'
import {
  bandOf,
  bridgeOf,
  COUNTRY_PATH,
  isAccessPoint,
  parseCountry,
  WIFI_COUNTRIES,
  wirelessFormat,
  wirelessPath,
  wirelessProblems,
  wirelessWarning,
  type WirelessValues,
} from '../../lib/wirelessForm'

const deviceColumns: Column<WirelessDevice>[] = [
  { label: 'Connected device', render: ({ mac, vendor }) => <MacAddress mac={mac} vendor={vendor} />, mono: true },
  { label: 'Signal', render: ({ signal }) => signal !== undefined && `${signal} dBm, ${signalQuality(signal)}` },
  { label: 'Received', render: ({ received }) => formatBytes(received), mono: true },
  { label: 'Sent', render: ({ sent }) => formatBytes(sent), mono: true },
]

const signalQuality = (dBm: number) => (dBm >= -60 ? 'good' : dBm >= -72 ? 'fair' : 'weak')

export default function WirelessPage() {
  const queryClient = useQueryClient()
  const { rows, node, data } = useQueuedConfig('interfaces')
  const system = useQueuedConfig('system')
  const info = useSystemInfo()
  const live = useInterfaces()
  const leaf = usePasswordLeaf()
  const format = useMemo(() => wirelessFormat(leaf), [leaf])

  const { tree } = node((tree) => ({ tree }), ['interfaces'])
  const networks = keptEntries(
    rows(
      (tree) => parseInterfaces(tree, 'wireless', format.parse),
      ({ name }) => wirelessPath(name),
    ),
  )
  const active = parseInterfaces(data?.data, 'wireless', format.parse).filter(({ disabled }) => !disabled)
  const devices = useLiveState({
    queryKey: ['wireless-devices'],
    queryFn: getWirelessDevices,
    enabled: active.some(isAccessPoint),
  })
  const devicesOf = (name: string) => devices.data?.interfaces.find((iface) => iface.name === name)?.devices ?? []
  const country = system.node((system) => parseCountry(system), COUNTRY_PATH)

  // After a commit, the last answer can be from before it.
  const isOutdated = live.isError || (live.isFetching && queryClient.getQueryState(['interfaces'])?.isInvalidated)

  function stateOf(name: string) {
    const network = active.find((other) => other.name === name)
    if (!network || !live.data || isOutdated || !['access-point', 'station'].includes(network.type)) return
    // It is "dormant" until the password was accepted.
    const works = live.data.find((other) => other.name === name)?.operState === 'up'
    if (network.type === 'station') return works ? CONNECTED : NOT_CONNECTED
    const count = devicesOf(name).length
    if (!works) return OFF_AIR
    return { ...ON_AIR, label: `On the air${devices.data ? `, ${count === 1 ? '1 device' : `${count} devices`}` : ''}` }
  }

  const type: InterfaceType<WirelessValues> = {
    node: 'wireless',
    kind: 'Wi-Fi network',
    prefix: 'wlan',
    format,
    describe: (network) => {
      const bridge = bridgeOf(network.name, tree)
      return [bridge && `in bridge ${bridge}`, ...describeNetwork(network)]
    },
    badges: ({ name }) => {
      const state = stateOf(name)
      return state && <Badge color={state.color}>{state.label}</Badge>
    },
    problem: (network) => wirelessWarning(network, networks, tree),
    table: ({ name }) =>
      active.some((network) => network.name === name && isAccessPoint(network)) &&
      devicesOf(name).length > 0 && (
        <DataTable
          embedded
          rows={devicesOf(name)}
          rowKey={({ mac }) => mac}
          columns={deviceColumns}
          empty="No devices connected."
        />
      ),
    Fields: WirelessFields,
    Options: WirelessOptions,
    without: ['mtu'],
  }

  const hasNoCard = !!live.data && !live.data.some(({ name }) => name.startsWith('wlan'))

  return (
    <>
      <AreaHelp text="To have Wi-Fi and LAN in one network, put both into a bridge with the addresses. Otherwise the Wi-Fi needs an address and a DHCP server of its own." />
      {hasNoCard && (
        <Alert color="yellow" py="xs" mb="md">
          The router shows no Wi-Fi interface. If it has no Wi-Fi card, or VyOS has no driver for it, it will reject all
          networks.
        </Alert>
      )}
      <LoadState
        loaded={system.loaded && (info.data !== undefined || info.isError)}
        isError={system.isError}
        error="Failed to load the country."
      >
        <CommitProblems problems={wirelessProblems(networks, country.country)} />
        {devices.isError && <LoadError>Failed to load the connected devices.</LoadError>}
        <Section
          title="Networks"
          help="After a change, a network can take a minute until it is on the air, and up to ten on some 5 GHz channels. If it stays off, look at the log of hostapd."
        >
          <InterfaceCards type={type} />
        </Section>
        <Section title="Settings">
          <SettingsForm
            target="Wi-Fi country"
            saved={{ country: country.country }}
            committed={{ country: country.committed.country }}
            toOps={(before, after) => fieldOps(COUNTRY_PATH, before, after, { country: [] })}
          >
            {({ values, update }) => (
              <SelectField
                label="Country"
                maw={360}
                options={[...WIFI_COUNTRIES.map(({ code }) => code), '00']}
                labels={{
                  ...Object.fromEntries(WIFI_COUNTRIES.map(({ code, name }) => [code, name])),
                  '00': 'Anywhere (only what is allowed everywhere)',
                }}
                empty="Not set"
                value={values.country}
                onChange={(value) => update('country', value)}
                hint="Decides which channels and how much power all Wi-Fi cards can use. A change interrupts all networks for a moment."
              />
            )}
          </SettingsForm>
        </Section>
      </LoadState>
    </>
  )
}

const ON_AIR = { label: 'On the air', color: 'green' }
const OFF_AIR = { label: 'Not on the air', color: 'yellow' }
const CONNECTED = { label: 'Connected', color: 'green' }
const NOT_CONNECTED = { label: 'Not connected', color: 'red' }

const PROTECTION: Record<string, string> = { '': 'no password', 'wpa+wpa2': 'WPA2 and WPA' }

function describeNetwork(network: WirelessValues): (string | false)[] {
  const { type, ssid, radio, channel, protection } = network
  if (!['access-point', 'station'].includes(type)) return ['only listens']
  const isAp = isAccessPoint(network)
  return [
    `${isAp ? 'network' : 'client of'} “${ssid}”`,
    PROTECTION[protection] ?? protection.toUpperCase(),
    isAp && `${bandOf(radio)} GHz`,
    isAp && Number(channel) > 0 && `channel ${channel}`,
  ]
}
