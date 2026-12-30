import { Alert, Anchor, Fieldset, SimpleGrid, Stack, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useDhcpScope } from '../../hooks/useDhcpServer'
import { useIsSince } from '../../hooks/useIsSince'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { dhcpClassPath } from '../../lib/dhcpClassForm'
import {
  BLANK_DHCP_OPTIONS,
  bootFileError,
  losesDefaultRoute,
  textError,
  timeOffsetError,
  type DhcpOptions,
} from '../../lib/dhcpOptions'
import { domainError, ipAddressError, numberError, prefixError } from '../../lib/fieldChecks'
import { fieldOf, type HasField } from '../../lib/formFields'
import { TIME_ZONES } from '../../lib/timeZones'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const ipv4 = (value: string) => ipAddressError(value, 'IPv4')

const PRECEDENCE = {
  network: undefined,
  subnet: undefined,
  range: 'What is set here is used instead of the settings of the subnet and the network.',
  reservation: 'What is set here is used instead of the settings of the range, the subnet and the network.',
  class: 'Only used where the reservation, range, subnet and network of a device have set nothing themselves.',
}

interface DhcpOptionFieldsProps {
  /** What has the options. */
  of: keyof typeof PRECEDENCE
  values: DhcpOptions
  onChange: (values: Partial<DhcpOptions>) => void
  submitted: boolean
  /** Only client classes lack some of them on some versions of VyOS. */
  hasField?: HasField
}

/** What the DHCP server tells devices. For a range or a reservation, all of it
 * is in one group that starts folded. */
export default function DhcpOptionFields(props: DhcpOptionFieldsProps) {
  const { values, hasField } = props
  const all = Object.keys(BLANK_DHCP_OPTIONS) as (keyof DhcpOptions)[]
  if (hasField && !all.some((key) => hasField(values, key))) return null

  const precedence = PRECEDENCE[props.of] && (
    <Text size="xs" c="dimmed">
      {PRECEDENCE[props.of]}
    </Text>
  )

  if (props.of === 'range' || props.of === 'reservation') {
    return (
      <OptionalFieldset
        legend={props.of === 'range' ? 'Settings for this range' : 'Settings for this device'}
        empty={isEmpty(values, ...all)}
      >
        <Stack gap="xs">
          {precedence}
          <BasicFields {...props} />
          <Groups {...props} />
        </Stack>
      </OptionalFieldset>
    )
  }
  return (
    <>
      <Fieldset legend="Settings for the devices">
        <Stack gap="xs">
          {precedence}
          <BasicFields {...props} />
        </Stack>
      </Fieldset>
      <Groups {...props} />
    </>
  )
}

const isEmpty = (values: DhcpOptions, ...keys: (keyof DhcpOptions)[]) =>
  keys.every((key) => !values[key] || !values[key].toString())

const fieldsOf = ({ values, onChange, hasField }: DhcpOptionFieldsProps) =>
  fieldOf<DhcpOptions>({ values, update: (key, value) => onChange({ [key]: value }), hasField })

const Columns = ({ children }: { children: ReactNode }) => (
  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
    {children}
  </SimpleGrid>
)

function BasicFields(props: DhcpOptionFieldsProps) {
  const { values } = props
  const field = fieldsOf(props)
  return (
    <Columns>
      <TextField
        label="Default router"
        placeholder="none"
        {...field('defaultRouter')}
        error={ipv4(values.defaultRouter)}
        hint="Usually the address of this router in the subnet. Without one, devices only reach their own network."
      />
      <ListField label="Name servers" placeholder="none" {...field('nameServers')} check={ipv4} />
      <TextField
        label="Domain"
        placeholder="none"
        {...field('domainName')}
        error={domainError(values.domainName)}
        hint="The domain that the devices are in, such as lan.example.com."
      />
      <ListField
        label="Search domains"
        placeholder="none"
        {...field('domainSearch')}
        check={domainError}
        hint="Devices try short names like nas in these domains."
      />
      <ListField
        label="Time servers"
        placeholder="none"
        {...field('ntpServers')}
        check={ipv4}
        hint="NTP servers that devices set their clock by."
      />
    </Columns>
  )
}

/** The options that few networks need, by what they are for. */
function Groups(props: DhcpOptionFieldsProps) {
  const { values } = props
  const tellsUnifi = useIsSince(2026, 11)
  const field = fieldsOf(props)
  return (
    <>
      <OptionalFieldset
        legend="Network boot (PXE)"
        empty={isEmpty(values, 'bootServer', 'bootFile', 'bootFileSize', 'tftpServer')}
      >
        <BootFields {...props} />
      </OptionalFieldset>
      <OptionalFieldset legend="Static routes for the devices" empty={isEmpty(values, 'routes')}>
        <RouteFields {...props} />
      </OptionalFieldset>
      <OptionalFieldset
        legend="UniFi and other access points"
        empty={isEmpty(values, 'unifiController', 'capwapController')}
      >
        <Columns>
          <TextField
            label="UniFi controller"
            placeholder="none"
            {...field('unifiController')}
            error={ipv4(values.unifiController)}
            hint={`UniFi devices in other networks than their controller find it by this address.${tellsUnifi ? '' : " This version of VyOS stores it, but doesn't tell the devices."}`}
          />
          <TextField
            label="CAPWAP controller"
            placeholder="none"
            {...field('capwapController')}
            error={ipv4(values.capwapController)}
            hint="The same for access points of other makers that use CAPWAP."
          />
        </Columns>
      </OptionalFieldset>
      <OptionalFieldset legend="Web proxy and login page" empty={isEmpty(values, 'wpadUrl', 'captivePortal')}>
        <Stack gap="xs">
          <TextField
            label="Proxy settings (WPAD)"
            placeholder="http://192.0.2.1/wpad.dat"
            {...field('wpadUrl')}
            error={textError(values.wpadUrl)}
            hint="The address of a file that tells browsers which proxy to use."
          />
          <TextField
            label="Captive portal"
            placeholder="https://portal.example.com/api"
            {...field('captivePortal')}
            error={textError(values.captivePortal)}
            hint="The address of the portal's API, not of its login page. Devices then open the login page by themselves."
          />
        </Stack>
      </OptionalFieldset>
      <OptionalFieldset legend="Time zone" empty={isEmpty(values, 'timeZone', 'timeOffset', 'oldTimeServers')}>
        <Columns>
          <SuggestField
            label="Time zone"
            placeholder="none"
            suggestions={TIME_ZONES}
            limit={50}
            {...field('timeZone')}
            hint="For devices without a setting of their own, such as phones."
          />
          <TextField
            label="Offset from UTC (seconds)"
            placeholder="none"
            {...field('timeOffset')}
            error={timeOffsetError(values.timeOffset)}
            hint="For old devices that don't know time zones. It doesn't follow daylight saving time."
          />
          <ListField
            label="Servers for the old time protocol"
            placeholder="none"
            {...field('oldTimeServers')}
            check={ipv4}
            hint="From before NTP. Nearly all devices use the time servers above instead."
          />
        </Columns>
      </OptionalFieldset>
      <OptionalFieldset
        legend="Rarely needed"
        empty={isEmpty(
          values,
          'mtu',
          'prefixLength',
          'ipv6Only',
          'serverAddress',
          'winsServers',
          'smtpServers',
          'popServers',
          'ipForwarding',
        )}
      >
        <Stack gap="xs">
          <Columns>
            <TextField
              label="MTU"
              inputMode="numeric"
              placeholder="automatic"
              {...field('mtu')}
              error={numberError(values.mtu, 576, 16000)}
              hint="The size of the largest packets that devices send."
            />
            <TextField
              label="Prefix length"
              inputMode="numeric"
              placeholder="that of the subnet"
              {...field('prefixLength')}
              error={numberError(values.prefixLength, 0, 32)}
              hint="Devices think that their network is this large, instead of the subnet."
            />
            <TextField
              label="IPv6 only (seconds)"
              inputMode="numeric"
              placeholder="off"
              {...field('ipv6Only')}
              error={numberError(values.ipv6Only, 0, 4294967295)}
              hint="Devices that support it use no IPv4 address for this time. Only for networks with NAT64."
            />
            <TextField
              label="Address of the DHCP server"
              placeholder="automatic"
              {...field('serverAddress')}
              error={ipv4(values.serverAddress)}
              hint="Devices renew their address there, instead of at the address that answered them."
            />
            <ListField
              label="WINS servers"
              placeholder="none"
              {...field('winsServers')}
              check={ipv4}
              hint="They find the names of old Windows computers."
            />
            <ListField label="Outgoing mail servers (SMTP)" placeholder="none" {...field('smtpServers')} check={ipv4} />
            <ListField label="Incoming mail servers (POP3)" placeholder="none" {...field('popServers')} check={ipv4} />
          </Columns>
          <CheckField
            label="Tell devices to forward traffic"
            {...field('ipForwarding')}
            hint="For devices that are routers themselves."
          />
        </Stack>
      </OptionalFieldset>
    </>
  )
}

function BootFields(props: DhcpOptionFieldsProps) {
  const { of, values } = props
  const field = fieldsOf(props)
  const { base, pageOf } = useDhcpScope()
  const { has } = useRouterOptions()
  const hasClasses = has([...dhcpClassPath(base, 'any'), 'option', 'bootfile-name'])
  const classes = (
    <Anchor component={Link} to={pageOf('classes')} inherit>
      client class
    </Anchor>
  )

  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        {of === 'range' ? (
          <>
            VyOS doesn't accept a boot server or boot file for a range. Set them for the subnet
            {hasClasses && <>, or in a {classes}</>}.
          </>
        ) : of === 'class' ? (
          'A boot file of a reservation, subnet or network is sent along with this one, and most devices then use that. Leave it empty there.'
        ) : (
          <>
            BIOS and UEFI devices need different files.
            {hasClasses && (
              <>
                {' '}
                For a network with both, leave the boot file empty here and add a {classes} for each kind.
              </>
            )}
          </>
        )}
      </Text>
      <Columns>
        {of !== 'range' && (
          <>
            <TextField
              label="Boot server"
              placeholder="192.0.2.5"
              {...field('bootServer')}
              error={ipv4(values.bootServer)}
              hint="The TFTP server that has the boot file. It has to be an address, a name doesn't work."
            />
            <TextField
              label="Boot file"
              placeholder={of === 'class' ? 'ipxe.efi' : 'undionly.kpxe'}
              {...field('bootFile')}
              error={bootFileError(values.bootFile)}
              hint="Its name on the boot server, for example undionly.kpxe for BIOS and ipxe.efi for UEFI."
            />
          </>
        )}
        <TextField
          label="TFTP server name"
          placeholder="none"
          {...field('tftpServer')}
          error={domainError(values.tftpServer)}
          hint="For devices that look for option 66, such as IP phones. An address or a name."
        />
        <TextField
          label="Boot file size (blocks)"
          inputMode="numeric"
          placeholder="none"
          {...field('bootFileSize')}
          error={numberError(values.bootFileSize, 1, 16)}
          hint="In blocks of 512 bytes. Hardly any device needs it."
        />
      </Columns>
    </Stack>
  )
}

function RouteFields({ values, onChange, submitted }: DhcpOptionFieldsProps) {
  const { routes } = values
  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        For networks that devices reach through another router than their default router.
      </Text>
      <EntriesField
        legend="Routes"
        entryName="route"
        entries={routes}
        onChange={(routes) => onChange({ routes })}
        blank={() => ({ network: '', router: '' })}
      >
        {({ network, router }, change, isNew) => (
          <Columns>
            <EntryNameField
              label="Network"
              names={routes.map((route) => route.network)}
              value={network}
              onChange={(network) => change({ network })}
              isNew={isNew}
              submitted={submitted}
              placeholder="10.0.0.0/8"
              check={(value) => prefixError(value, false)}
            />
            <TextField
              label="Router"
              required
              placeholder="192.0.2.2"
              value={router}
              onChange={(router) => change({ router })}
              error={ipv4(router) ?? (submitted && !router.trim() && 'Enter an address.')}
              hint="Its address in the subnet of the devices."
            />
          </Columns>
        )}
      </EntriesField>
      {losesDefaultRoute(values) && (
        <Alert color="yellow" py="xs">
          Devices with these routes ignore a default router that is set elsewhere, and lose their internet access. Enter
          the default router above too.
        </Alert>
      )}
    </Stack>
  )
}
