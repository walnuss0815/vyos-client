import { Alert, SimpleGrid, Stack } from '@mantine/core'
import CheckField from '../../components/CheckField'
import ListField from '../../components/ListField'
import OptionalFieldset from '../../components/OptionalFieldset'
import SelectField from '../../components/SelectField'
import TextField from '../../components/TextField'
import CommonOptions from '../../components/interfaces/CommonOptions'
import EapolFields from '../../components/interfaces/EapolFields'
import InterfaceCards, { type InterfaceType } from '../../components/interfaces/InterfaceCards'
import type { TypeFieldsProps } from '../../components/interfaces/InterfaceForm'
import { useInterfaceNames } from '../../hooks/useInterfaceNames'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import {
  BOND_HASH_POLICIES,
  arpStops,
  BOND_MODES,
  bondFormat,
  canMonitorArp,
  evpnSegmentError,
  isLacp,
  macError,
  primaryError,
  systemMacError,
  type BondValues,
} from '../../lib/interfaceConfigForm'
import { interfacePath } from '../../lib/interfaceParse'
import { isEthernetInterface } from '../../lib/interfaceType'

const BOND: InterfaceType<BondValues> = {
  node: 'bonding',
  kind: 'bond',
  prefix: 'bond',
  format: bondFormat,
  describe: ({ members, mode, primary }) => [
    members.length > 0 ? `members ${members.join(', ')}` : 'no members',
    mode || '802.3ad',
    primary && `primary ${primary}`,
  ],
  Fields: BondFields,
  Options: BondOptions,
}

export default function BondingPage() {
  return <InterfaceCards type={BOND} />
}

function BondFields({ isNew, values, update, submitted }: TypeFieldsProps<BondValues>) {
  const ports = useInterfaceNames().filter(isEthernetInterface)

  return (
    <>
      <ListField
        label="Members"
        required={isNew}
        placeholder="eth1"
        suggestions={ports}
        value={values.members}
        onChange={(members) => update({ members })}
        error={submitted && isNew && values.members.length === 0 && 'Add at least one member.'}
        hint="The ports that work together as one link. They can't have addresses, VLANs or a VRF of their own."
      />
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField
          label="Mode"
          options={BOND_MODES}
          empty="Default (802.3ad)"
          value={values.mode}
          onChange={(mode) => update({ mode })}
          hint="802.3ad (LACP) needs a switch that supports it. active-backup works with any switch."
        />
        <SelectField
          label="Primary member"
          options={values.members}
          empty="None"
          value={values.primary}
          onChange={(primary) => update({ primary })}
          error={primaryError(values)}
          hint="Used whenever it is up. Only for active-backup and the two load balancing modes."
        />
        <SelectField
          label="Hash policy"
          options={BOND_HASH_POLICIES}
          empty="Default (layer2)"
          value={values.hashPolicy}
          onChange={(hashPolicy) => update({ hashPolicy })}
          hint="What decides which member a connection uses. Only for 802.3ad, xor-hash and transmit-load-balance."
        />
        <SelectField
          label="LACP rate"
          options={['slow', 'fast']}
          empty="Default (slow)"
          value={values.lacpRate}
          onChange={(lacpRate) => update({ lacpRate })}
          hint="How often the other side sends its state: every 30 seconds or every second. Only for 802.3ad."
        />
        <TextField
          label="Minimum links"
          inputMode="numeric"
          placeholder="0"
          value={values.minLinks}
          onChange={(minLinks) => update({ minLinks })}
          error={numberError(values.minLinks, 0, 16)}
          hint="How many members have to be up for the bond to be up. Only for 802.3ad."
        />
      </SimpleGrid>
    </>
  )
}

/** The rare options of a bond, and those of any interface. */
function BondOptions(props: TypeFieldsProps<BondValues>) {
  const { name, values, update } = props
  const { linkInterval, arpInterval, arpTargets, systemMac, evpnUplink, evpnSegment, evpnSystemMac, evpnPreference } = values
  const hasArp = !!arpInterval || arpTargets.length > 0

  return (
    <>
      <CommonOptions {...props} />
      <OptionalFieldset legend="Check of the members" empty={!linkInterval && !hasArp}>
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Check the link every (ms)"
              inputMode="numeric"
              placeholder="100"
              value={linkInterval}
              onChange={(value) => update({ linkInterval: value })}
              error={linkInterval.trim() === '0' ? undefined : linkIntervalError(linkInterval)}
              hint="How fast the bond notices an unplugged cable. 0 switches the check off."
            />
            {(canMonitorArp(values) || hasArp) && (
              <TextField
                label="Ask with ARP every (ms)"
                inputMode="numeric"
                placeholder="never"
                value={arpInterval}
                onChange={(value) => update({ arpInterval: value })}
                error={
                  Number(arpInterval) > 0 && !canMonitorArp(values)
                    ? 'Not possible with 802.3ad and the two load balancing modes.'
                    : numberError(arpInterval, 0, 4294967295)
                }
                hint="Also notices a failure behind the next switch, where the link stays up. For an existing bond, it only works after its mode was changed or the router was restarted."
              />
            )}
          </SimpleGrid>
          {(canMonitorArp(values) || hasArp) && (
            <ListField
              label="Addresses to ask"
              placeholder="192.0.2.1"
              value={arpTargets}
              onChange={(value) => update({ arpTargets: value })}
              check={(address) => ipAddressError(address, 'IPv4')}
              error={arpTargets.length > 16 && 'Enter at most 16 addresses.'}
              hint="Devices that always answer, such as the next router. Without them, the bond asks nobody."
            />
          )}
          {arpStops(values) && (
            <Alert color="yellow" py="xs">
              Set the check of the link to 0. With both, VyOS stops asking with ARP at the next change of the bond.
            </Alert>
          )}
        </Stack>
      </OptionalFieldset>
      <EapolFields
        path={interfacePath('bonding', name)}
        eapol={values.eapol}
        onChange={(eapol) => update({ eapol })}
      />
      <OptionalFieldset
        legend="EVPN multihoming"
        empty={!evpnUplink && !evpnSegment && !evpnSystemMac && !evpnPreference}
      >
        <Stack gap="xs">
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <TextField
              label="Segment ID"
              value={evpnSegment}
              onChange={(value) => update({ evpnSegment: value })}
              error={evpnSegmentError(evpnSegment)}
              hint="The same on every router that this device is connected to. A number needs the system MAC address too, 10 bytes don't."
            />
            <TextField
              label="Segment system MAC"
              value={evpnSystemMac}
              onChange={(value) => update({ evpnSystemMac: value })}
              error={macError(evpnSystemMac)}
              hint="Also the same on all of these routers."
            />
            <TextField
              label="Preference"
              inputMode="numeric"
              placeholder="32767"
              value={evpnPreference}
              onChange={(value) => update({ evpnPreference: value })}
              error={numberError(evpnPreference, 1, 65535)}
              hint="The router with the highest one sends broadcasts to the device."
            />
          </SimpleGrid>
          <CheckField
            label="Leads to the VXLAN network (uplink)"
            value={evpnUplink}
            onChange={(value) => update({ evpnUplink: value })}
            hint="If all uplinks are down, the router also takes down its links to the devices, so that they use another router."
          />
        </Stack>
      </OptionalFieldset>
      {/* Only LACP sends it, but an existing one has to be removable. */}
      {(isLacp(values) || systemMac) && (
        <OptionalFieldset legend="Other LACP options" empty={!systemMac}>
          <TextField
            label="System MAC"
            value={systemMac}
            onChange={(value) => update({ systemMac: value })}
            error={systemMacError(values)}
            hint="How the router names itself to the switch. Two routers with the same one look like a single device."
          />
        </OptionalFieldset>
      )}
    </>
  )
}

const linkIntervalError = (interval: string) => numberError(interval, 50, 1000) && 'Enter 0, or a number from 50 to 1000.'
