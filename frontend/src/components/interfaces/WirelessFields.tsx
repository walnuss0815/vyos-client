import { Alert, SimpleGrid, Stack } from '@mantine/core'
import { useOtherInterfaces } from '../../hooks/useOtherInterfaces'
import { usePasswordLeaf } from '../../hooks/usePasswordLeaf'
import { ipAddressError, macError, numberError } from '../../lib/fieldChecks'
import {
  bandOf,
  blankRadiusServer,
  cardOf,
  hasCapability,
  isAccessPoint,
  isWpa,
  RADIUS_PROBLEM,
  wirelessErrors,
  wirelessFormat,
  wirelessMissing,
  wirelessPath,
  withProtection,
  withRadio,
  widthsFor,
  type Protection,
  type Radio,
  type Width,
  type WirelessValues,
} from '../../lib/wirelessForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SecretField from '../SecretField'
import SelectField from '../SelectField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'
import CommonOptions from './CommonOptions'
import type { TypeFieldsProps } from './InterfaceForm'
import { typeFields } from './typeFields'
import WirelessCapabilities from './WirelessCapabilities'

type Props = TypeFieldsProps<WirelessValues>

const TYPES = {
  'access-point': 'Access point',
  station: 'Client of another Wi-Fi',
  monitor: 'Only listens (monitor)',
}
const RADIO_LABELS: Record<Radio, string> = {
  ax2: '2.4 GHz, Wi-Fi 6 (ax)',
  n: '2.4 GHz, Wi-Fi 4 (n)',
  ax5: '5 GHz, Wi-Fi 6 (ax)',
  ac: '5 GHz, Wi-Fi 5 (ac)',
  ax6: '6 GHz, Wi-Fi 6E (ax)',
  g: '2.4 GHz, very slow (g)',
  b: '2.4 GHz, very slow (b)',
  a: '5 GHz, very slow (a)',
}
const PROTECTIONS = {
  wpa3: 'WPA3',
  wpa2: 'WPA2',
  'wpa+wpa2': 'WPA2 and WPA (old)',
  wpa: 'WPA, insecure',
  wep: 'WEP, broken',
}
const CHANNELS = { 2.4: ['1', '6', '11'], 5: ['36', '40', '44', '48', '100', '116', '132'], 6: ['5', '37', '69'] }
const CHANNEL_HINTS = {
  2.4: '1, 6 and 11 don’t disturb each other.',
  5: 'From 52 to 144, the router first listens for radar, often for one minute and up to ten.',
  6: '5, 37 and 69 are the ones that devices look for first.',
}
const CIPHERS = ['CCMP', 'GCMP', 'CCMP-256', 'GCMP-256', 'TKIP']

const useFields = (props: Props) => typeFields(props, wirelessErrors(props.values), wirelessMissing(props.values))

/** What every Wi-Fi network needs. */
export function WirelessFields(props: Props) {
  const { name, values, update } = props
  const { type, ssid, radio, channel, width, protection, password, wepKey, isSet } = values
  const field = useFields(props)
  const leaf = usePasswordLeaf()
  const { others } = useOtherInterfaces('wireless', wirelessFormat(leaf), name)
  const isAp = isAccessPoint(values)
  const band = bandOf(radio) as keyof typeof CHANNELS

  return (
    <>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField label="Role" options={Object.keys(TYPES).slice(0, 2)} labels={TYPES} empty="Default (only listens)" {...field('type')} />
        {(!!type && type !== 'monitor') || ssid ? (
          <TextField
            label="Network name (SSID)"
            required
            placeholder="Home"
            {...field('ssid')}
            hint={isAp ? 'What devices show in their list of networks.' : 'Exactly as the other network is called.'}
          />
        ) : (
          <span />
        )}
        {(isAp || radio) && (
          <SelectField
            label="Band"
            options={Object.keys(RADIO_LABELS)}
            labels={RADIO_LABELS}
            empty="Default (2.4 GHz, very slow)"
            {...field('radio')}
            onChange={(radio) => update(withRadio(values, radio as Radio | ''))}
            hint="5 GHz is faster, 2.4 GHz reaches further. The card has to support your choice. For both bands, most cards need a second network with the same name, on their second radio."
          />
        )}
        {(isAp || channel) && (
          <SuggestField
            label="Channel"
            inputMode="numeric"
            placeholder="automatic"
            suggestions={CHANNELS[band]}
            {...field('channel')}
            hint={`${CHANNEL_HINTS[band]} Which are allowed depends on the country. Some cards can't choose by themselves: enter a number if the network doesn't start.`}
          />
        )}
        {isAp && (width || widthsFor(radio, channel).length > 0) && (
          <SelectField
            label="Channel width"
            options={[...widthsFor(radio, channel), 'custom']}
            labels={{ 40: '40 MHz', 80: '80 MHz', 160: '160 MHz', custom: 'Set by hand, see below' }}
            empty="20 MHz"
            {...field('width')}
            onChange={(width) => update({ width: width as Width })}
            hint={`Wider is faster, but disturbs more neighbors. ${band === 2.4 ? 'On 2.4 GHz, 20 MHz is best nearly everywhere.' : radio === 'ax5' ? 'With Wi-Fi 6 on 5 GHz, VyOS can’t do more than 40. Wi-Fi 5 with 80 can be faster.' : '80 is usual.'}`}
          />
        )}
        <SuggestField
          label="Wi-Fi card"
          placeholder="phy0"
          suggestions={[...new Set(['phy0', 'phy1', ...others.map(cardOf)])]}
          {...field('card')}
          hint="The first card, or the first radio of a card, is phy0. Several networks can share one."
        />
      </SimpleGrid>
      {(type === 'access-point' || type === 'station' || protection) && (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SelectField
            label="Protection"
            options={Object.keys(PROTECTIONS).filter((option) =>
              type === 'station' ? ['wpa2', 'wpa3'].includes(option) : option !== 'wep',
            )}
            labels={PROTECTIONS}
            empty="None, open for everyone"
            {...field('protection')}
            onChange={(protection) => update(withProtection(values, protection as Protection))}
            hint="WPA2 works with nearly all devices. WPA3 is safer, but devices from before 2019 often can't use it."
          />
          {isWpa(protection) && (
            <SecretField
              label="Wi-Fi password"
              required={values.radiusServers.length === 0}
              {...field('password')}
              value={password}
              isSet={isSet.password}
              path={wirelessPath(name, 'security', 'wpa', leaf)}
              hint={isAp ? '8 to 63 characters. Longer is safer.' : undefined}
            />
          )}
          {protection === 'wep' && (
            <SecretField
              label="WEP key"
              required
              {...field('wepKey')}
              value={wepKey}
              isSet={isSet.wepKeys > 0}
              path={wirelessPath(name, 'security', 'wep', 'key')}
              hint={`10, 26 or 32 hexadecimal digits.${isSet.wepKeys > 1 ? ` Replaces all ${isSet.wepKeys} keys.` : ''}`}
            />
          )}
        </SimpleGrid>
      )}
      <ProtectionWarning {...values} />
    </>
  )
}

function ProtectionWarning({ type, protection, ciphers }: WirelessValues) {
  const warning =
    protection === 'wep'
      ? 'WEP is broken: anyone nearby can get in within minutes. Choose WPA2 or WPA3.'
      : type === 'access-point' && protection === ''
        ? 'Anyone nearby can use this network and read its traffic.'
        : ['wpa', 'wpa+wpa2'].includes(protection) && type === 'access-point'
          ? `WPA is outdated and can be attacked.${ciphers.length === 0 ? ' VyOS then also uses the old encryption TKIP, which limits the Wi-Fi to 54 Mbit/s. To avoid that, choose CCMP below, or WPA2 here.' : ''}`
          : undefined
  return (
    warning && (
      <Alert color="yellow" py="xs">
        {warning}
      </Alert>
    )
  )
}

/** The less common options of a Wi-Fi network. */
export function WirelessOptions(props: Props) {
  const { values, update, submitted } = props
  const { type, protection, radio, radiusServers, radiusSource, username, accepted, denied, access, capabilities } = values
  const field = useFields(props)
  const isAp = isAccessPoint(values)
  const wpa = isWpa(protection)
  const group = (keys: (keyof WirelessValues)[]) => keys.every((key) => !values[key] || !values[key].toString())

  const noAccess = group(['access', 'accepted', 'denied', 'maxStations', 'isolated', 'dropWeak'])
  const noVisibility = group(['hidden', 'lessPower', 'stationary'])
  const noProtection = group(['frameProtection', 'beaconProtection', 'ciphers', 'groupCipher', 'groupMgmtCipher'])
  const noRadius = radiusServers.length === 0 && !radiusSource

  return (
    <>
      {(type === 'station' || username || values.bssid) && (
        <OptionalFieldset legend="Company network or certain access point" empty={!username && !values.bssid}>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="User name"
              {...field('username')}
              hint="For networks that ask for a user name and a password (WPA Enterprise with PEAP). VyOS doesn't check the certificate of the network."
            />
            <TextField
              label="MAC address of the access point"
              placeholder="any"
              {...field('bssid')}
              error={macError(values.bssid)}
              hint="Only connects to this one if several have the same name (BSSID)."
            />
          </SimpleGrid>
        </OptionalFieldset>
      )}

      {(isAp || !noAccess) && (
        <OptionalFieldset legend="Who can connect" empty={noAccess}>
          <Stack gap="xs">
            <CheckField
              label="Keep devices apart"
              {...field('isolated')}
              hint="They reach the internet, but not each other. Good for guests."
            />
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Devices"
                options={['deny']}
                labels={{ accept: 'All but the blocked', deny: 'Only the allowed ones' }}
                empty="All but the blocked"
                {...field('access')}
                hint="By MAC address. No replacement for a password: anyone can copy such an address, and phones often use a random one."
              />
              <TextField
                label="Most devices at once"
                inputMode="numeric"
                placeholder="no limit"
                {...field('maxStations')}
              />
              {(access === 'deny' || accepted.length > 0) && (
                <ListField label="Allowed devices" placeholder="00:53:00:12:34:56" {...field('accepted')} check={macError} />
              )}
              {(access !== 'deny' || denied.length > 0) && (
                <ListField label="Blocked devices" placeholder="00:53:00:12:34:56" {...field('denied')} check={macError} />
              )}
            </SimpleGrid>
            <CheckField
              label="Disconnect devices with a bad connection"
              {...field('dropWeak')}
              hint="When too many packets to them get lost, so that they look for a better access point."
            />
          </Stack>
        </OptionalFieldset>
      )}

      {(isAp || !noVisibility) && (
        <OptionalFieldset legend="Visibility and range" empty={noVisibility}>
          <Stack gap="xs">
            <CheckField
              label="Hide the network name"
              {...field('hidden')}
              hint="Devices then need the name typed in. This is no protection: the name is still easy to find out."
            />
            <TextField
              label="Send weaker by (dB)"
              inputMode="numeric"
              placeholder="0"
              {...field('lessPower')}
              hint="Tells devices to use less power than the country allows. 3 is half of it."
            />
            <CheckField
              label="The access point never moves"
              {...field('stationary')}
              hint="Devices that ask where they are can then rely on its position."
            />
          </Stack>
        </OptionalFieldset>
      )}

      {((isAp && wpa) || !noProtection) && (
        <OptionalFieldset legend="Encryption in detail" empty={noProtection}>
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <SelectField
                label="Protect management frames"
                options={['optional', 'required']}
                labels={{ disabled: 'No', optional: 'If the device can', required: 'Required' }}
                empty="Default (no)"
                {...field('frameProtection')}
                hint="Keeps others from disconnecting your devices. WPA3 needs it. With WPA2, old devices can't connect if it is required."
              />
              <ListField
                label="Ciphers"
                placeholder={protection === 'wpa3' ? 'all secure ones' : protection === 'wpa2' ? 'CCMP' : 'TKIP'}
                suggestions={CIPHERS}
                {...field('ciphers')}
                check={cipherError}
                hint="CCMP is AES, which all devices since 2006 know. TKIP is insecure and slow."
              />
              <SelectField
                label="Cipher for broadcasts"
                options={CIPHERS}
                empty="Automatic"
                {...field('groupCipher')}
                hint="All devices have to support it."
              />
              <SelectField
                label="Cipher for management frames"
                options={['BIP-GMAC-256', 'BIP-CMAC-256', 'BIP-GMAC-128']}
                empty="Default (AES-128-CMAC)"
                {...field('groupMgmtCipher')}
                hint="All devices have to support it."
              />
            </SimpleGrid>
            <CheckField
              label="Protect beacons"
              {...field('beaconProtection')}
              hint="Devices then notice a copy of this network. Only works with protected management frames, and if the card can do it."
            />
          </Stack>
        </OptionalFieldset>
      )}

      {((isAp && wpa) || !noRadius) && (
        <OptionalFieldset legend="Users from a RADIUS server (WPA Enterprise)" empty={noRadius}>
          <Stack gap="xs">
            <Alert color="yellow" py="xs">
              {RADIUS_PROBLEM}
            </Alert>
            <EntriesField
              legend="Servers"
              entryName="server"
              entries={radiusServers}
              onChange={(radiusServers) => update({ radiusServers })}
              blank={() => blankRadiusServer}
            >
              {(server, change, isNew) => (
                <Stack gap="xs">
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <EntryNameField
                      label="Address"
                      names={radiusServers.map(({ address }) => address)}
                      value={server.address}
                      onChange={(address) => change({ address })}
                      isNew={isNew}
                      submitted={submitted}
                      placeholder="192.0.2.10"
                      check={ipAddressError}
                    />
                    <TextField
                      label="Port"
                      inputMode="numeric"
                      placeholder="1812"
                      value={server.port}
                      onChange={(port) => change({ port })}
                      error={numberError(server.port, 1, 65535)}
                    />
                  </SimpleGrid>
                  <SecretField
                    label="Key"
                    required
                    value={server.key}
                    onChange={(key) => change({ key })}
                    isSet={server.isSet.key}
                    path={wirelessPath(props.name, 'security', 'wpa', 'radius', 'server', server.address.trim(), 'key')}
                    error={submitted && !server.key && !server.isSet.key && 'Enter the key.'}
                    hint="The same as on the server."
                  />
                  <CheckField
                    label="Also send who is connected, and how long (accounting)"
                    value={server.accounting}
                    onChange={(accounting) => change({ accounting })}
                  />
                  <CheckField label="Disabled" value={server.disabled} onChange={(disabled) => change({ disabled })} />
                </Stack>
              )}
            </EntriesField>
            <TextField
              label="Own address for the servers"
              placeholder="automatic"
              {...field('radiusSource')}
              error={ipAddressError(radiusSource, 'IPv4')}
            />
          </Stack>
        </OptionalFieldset>
      )}

      {(isAp || radio || hasCapability(capabilities, 'ht') || hasCapability(capabilities, 'vht') || hasCapability(capabilities, 'he')) && (
        <WirelessCapabilities values={values} onChange={(capabilities) => update({ capabilities })} />
      )}
      <CommonOptions {...props} />
      <OptionalFieldset legend="Performance" empty={!values.clientThreads}>
        <CheckField
          label="A thread for each device"
          {...field('clientThreads')}
          hint="Can help if many devices are busy and the router has several CPUs. Usually not needed."
        />
      </OptionalFieldset>
    </>
  )
}

const cipherError = (cipher: string) => (CIPHERS.includes(cipher) ? undefined : `Choose from ${CIPHERS.join(', ')}.`)
