import { Alert, Anchor, SimpleGrid, Stack } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useDhcpScope, useDhcpServer } from '../../hooks/useDhcpServer'
import { useInterfaceNamesIn } from '../../hooks/useInterfaceNamesIn'
import { useInterfaces } from '../../hooks/useInterfaces'
import { usePkiNames } from '../../hooks/usePkiNames'
import { useServiceConfig } from '../../hooks/useServiceConfig'
import { dhcpNameError, ipAddressError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import {
  DHCP_LOG_LEVELS,
  dhcpServerToOps,
  HA_MODES,
  HA_ROLES,
  type DhcpServerValues,
} from '../../lib/serviceDhcpServerForm'
import CheckField from '../CheckField'
import IssuerNote from '../IssuerNote'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import SettingsForm from '../SettingsForm'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

/** What applies to all networks of the DHCP server. */
export default function DhcpServerSettings() {
  const { base, vrf, inScope, dhcpServer } = useDhcpServer()
  const { dnsForwarding } = useServiceConfig()

  return (
    <SettingsForm<DhcpServerValues>
      target={inScope('DHCP server')}
      saved={dhcpServer}
      committed={dhcpServer.committed}
      toOps={(before, after) => dhcpServerToOps(base, before, after)}
    >
      {(form) => (
        <Stack gap="sm">
          <CheckField
            label="Names of the devices in DNS"
            {...fieldOf(form)('hostNames')}
            hint={`Adds the devices to the host names of this router, ${vrf ? 'such as laptop' : 'with the domain of their network: laptop.lan.example.com'}. The devices choose their names themselves.`}
          />
          {form.values.hostNames && (!dnsForwarding.enabled || dnsForwarding.ignoreHostsFile) && (
            <Alert color="yellow" py="xs">
              {dnsForwarding.enabled ? 'DNS forwarding ignores' : 'DNS forwarding is off, so nobody can ask for'} the host
              names of this router.{' '}
              <Anchor component={Link} to="/service/dns-forwarding" inherit>
                Change it
              </Anchor>
            </Alert>
          )}
          {vrf && form.values.hostNames && (
            <Alert color="yellow" py="xs">
              For a VRF, VyOS doesn't add the domain of the network. If the router's own DHCP server has a subnet with the
              same ID, the names even get the domain of that one: use other IDs here.
            </Alert>
          )}
          <ListenFields {...form} />
          <HighAvailabilityFields {...form} />
        </Stack>
      )}
    </SettingsForm>
  )
}

function ListenFields(form: FormState<DhcpServerValues>) {
  const { listenInterfaces, listenAddresses, logLevel } = form.values
  const field = fieldOf(form)
  const { names } = useInterfaceNamesIn(useDhcpScope().vrf)

  return (
    <OptionalFieldset
      legend={form.hasField(form.values, 'logLevel') ? 'Where the server answers, and its log' : 'Where the server answers'}
      empty={listenInterfaces.length + listenAddresses.length === 0 && !logLevel}
    >
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <ListField
            label="Only on these interfaces"
            placeholder="all"
            suggestions={names}
            {...field('listenInterfaces')}
          />
          <ListField
            label="Only for relays, on these addresses"
            placeholder="none"
            {...field('listenAddresses')}
            check={(value) => ipAddressError(value, 'IPv4')}
            error={listenInterfaces.length > 0 && listenAddresses.length > 0 && 'Choose either interfaces or addresses.'}
            hint="Addresses of this router that DHCP relays send their requests to."
          />
          <SelectField
            label="Log level"
            options={DHCP_LOG_LEVELS}
            empty="Default (info)"
            {...field('logLevel')}
          />
        </SimpleGrid>
        {listenInterfaces.length > 0 && (
          <Alert color="yellow" py="xs">
            Devices on all other interfaces get no addresses, also those of the networks below them.
          </Alert>
        )}
        {listenAddresses.length > 0 && (
          <Alert color="yellow" py="xs">
            The server then only answers requests from DHCP relays. Devices that are directly in a network of this router
            get no addresses anymore.
          </Alert>
        )}
      </Stack>
    </OptionalFieldset>
  )
}

function HighAvailabilityFields(form: FormState<DhcpServerValues>) {
  const { values, submitted } = form
  const { haRole, haAddress, haPeerAddress, haPeerName, haMode, haCertificate, haCa } = values
  const field = fieldOf(form)
  const { certificates, cas } = usePkiNames()
  const { vrf } = useDhcpScope()
  const { names } = useInterfaceNamesIn(vrf)
  const live = useInterfaces().data?.filter(({ name }) => names.includes(name))
  const addresses = live?.flatMap((iface) => iface.addresses.map(({ address }) => address))

  // VyOS accepts the mode alone.
  const isOn = [haRole, haAddress, haPeerAddress, haPeerName, haCertificate, haCa].some((text) => text.trim())
  const missing = (text: string, error: string) => submitted && isOn && !text.trim() && error

  return (
    <OptionalFieldset legend="High availability" empty={!isOn && !haMode}>
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SelectField
            label="This router is the"
            options={HA_ROLES}
            empty="not chosen"
            {...field('haRole')}
            hint="Two routers share the networks, and one can take over from the other. One is the primary, the other the secondary."
            error={missing(haRole, 'Choose one, and the other one on the other router.')}
          />
          <SelectField
            label="Mode"
            options={HA_MODES}
            empty="Default (active-active)"
            {...field('haMode')}
            hint="With active-active, both answer and share the devices. With active-passive, the secondary only answers if the primary is gone."
          />
          <SuggestField
            label="Address of this router"
            placeholder="192.0.2.1"
            suggestions={[...new Set(addresses)]}
            {...field('haAddress')}
            error={ipAddressError(haAddress) ?? missing(haAddress, 'Enter an address.')}
            hint="Its own fixed address, not a virtual one that moves to the other router."
          />
          <TextField
            label="Address of the other router"
            placeholder="192.0.2.2"
            {...field('haPeerAddress')}
            error={ipAddressError(haPeerAddress) ?? missing(haPeerAddress, 'Enter an address.')}
            hint="Both need the same networks, subnet IDs, ranges and mode. Their firewalls have to allow TCP port 647."
          />
          <TextField
            label="Host name of the other router"
            placeholder="router2"
            {...field('haPeerName')}
            error={dhcpNameError(haPeerName) ?? missing(haPeerName, 'Enter its host name.')}
            hint="Exactly as in System > General on the other router, without the domain. The two need different names."
          />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <SuggestField
            label="Certificate of this router"
            placeholder="none"
            suggestions={certificates}
            {...field('haCertificate')}
            error={haCa.trim() && !haCertificate.trim() && 'Choose a certificate too.'}
            hint="From PKI, with its private key. Without certificates, the two routers talk unencrypted."
          />
          <SuggestField
            label="Certificate authority"
            placeholder="none"
            suggestions={cas}
            {...field('haCa')}
            error={haCertificate.trim() && !haCa.trim() && 'Choose the authority too.'}
            hint="From PKI. It has to have signed the certificates of both routers."
          />
        </SimpleGrid>
        <IssuerNote cas={[haCa.trim()]}>
          the two routers can't connect to each other. Use certificates of a CA that no other CA has signed.
        </IssuerNote>
        {addresses && haAddress.trim() && !ipAddressError(haAddress) && !addresses.includes(haAddress.trim()) && (
          <Alert color="yellow" py="xs">
            No interface of {vrf ? `VRF ${vrf}` : 'this router'} has the address {haAddress.trim()} at the moment. Without it, the whole DHCP server
            doesn't start, although VyOS accepts the setting.
          </Alert>
        )}
      </Stack>
    </OptionalFieldset>
  )
}
