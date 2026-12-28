import { SimpleGrid, Stack, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { textError } from '../../lib/dhcpOptions'
import { dhcpNameError, domainError, ipAddressError, numberError } from '../../lib/fieldChecks'
import { BLANK_DHCPV6_OPTIONS, type Dhcpv6Options } from '../../lib/serviceDhcpv6ServerForm'
import { TIME_ZONES } from '../../lib/timeZones'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const ipv6 = (value: string) => ipAddressError(value, 'IPv6')

interface Dhcpv6OptionFieldsProps {
  /** What has the options. */
  of: 'network' | 'subnet' | 'range' | 'reservation'
  values: Dhcpv6Options
  onChange: (values: Partial<Dhcpv6Options>) => void
}

/** What the DHCPv6 server tells devices. For a range or a reservation, all of
 * it is in one group that starts folded. */
export default function Dhcpv6OptionFields(props: Dhcpv6OptionFieldsProps) {
  if (props.of === 'range' || props.of === 'reservation') {
    const all = Object.keys(BLANK_DHCPV6_OPTIONS) as (keyof Dhcpv6Options)[]
    return (
      <OptionalFieldset
        legend={props.of === 'range' ? 'Settings for this range' : 'Settings for this device'}
        empty={isEmpty(props.values, ...all)}
      >
        <Stack gap="xs">
          <Text size="xs" c="dimmed">
            What is set here is used instead of the settings of the {props.of === 'reservation' && 'range, the '}subnet and
            the network.
          </Text>
          <BasicFields {...props} />
          <Groups {...props} />
        </Stack>
      </OptionalFieldset>
    )
  }
  return (
    <>
      <OptionalFieldset
        legend="Settings for the devices"
        empty={isEmpty(props.values, 'nameServers', 'domainSearch', 'sntpServers')}
      >
        <BasicFields {...props} />
      </OptionalFieldset>
      <Groups {...props} />
    </>
  )
}

const isEmpty = (values: Dhcpv6Options, ...keys: (keyof Dhcpv6Options)[]) => keys.every((key) => values[key].length === 0)

const fieldsOf = ({ values, onChange }: Dhcpv6OptionFieldsProps) => {
  return <K extends keyof Dhcpv6Options>(key: K) => ({
    value: values[key],
    onChange: (value: Dhcpv6Options[K]) => onChange({ [key]: value }),
  })
}

const Columns = ({ children }: { children: ReactNode }) => (
  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
    {children}
  </SimpleGrid>
)

function BasicFields(props: Dhcpv6OptionFieldsProps) {
  const field = fieldsOf(props)
  return (
    <Columns>
      <ListField label="Name servers" placeholder="none" {...field('nameServers')} check={ipv6} />
      <ListField
        label="Search domains"
        placeholder="none"
        {...field('domainSearch')}
        check={domainError}
        hint="Devices try short names like nas in these domains."
      />
      <ListField label="Time servers" placeholder="none" {...field('sntpServers')} check={ipv6} />
    </Columns>
  )
}

/** The options that few networks need, by what they are for. */
function Groups(props: Dhcpv6OptionFieldsProps) {
  const { of, values } = props
  const field = fieldsOf(props)
  return (
    <>
      <OptionalFieldset legend="IP phones" empty={isEmpty(values, 'sipServers', 'ciscoTftpServers')}>
        <Columns>
          <ListField
            label="SIP servers"
            placeholder="none"
            {...field('sipServers')}
            check={(value) => (value.includes(':') ? ipv6(value) : domainError(value))}
            hint="Addresses or names of phone systems."
          />
          <ListField
            label="TFTP servers for Cisco phones"
            placeholder="none"
            {...field('ciscoTftpServers')}
            check={ipv6}
            error={of === 'subnet' && values.ciscoTftpServers.length > 2 && 'Enter at most two.'}
            hint="Current versions of VyOS store it, but don't tell the phones."
          />
        </Columns>
      </OptionalFieldset>
      <OptionalFieldset
        legend="Login page and access points"
        empty={isEmpty(values, 'captivePortal', 'capwapController')}
      >
        <Columns>
          <TextField
            label="Captive portal"
            placeholder="https://portal.example.com/api"
            {...field('captivePortal')}
            error={textError(values.captivePortal)}
            hint="The address of the portal's API, not of its login page. Devices then open the login page by themselves."
          />
          <TextField
            label="CAPWAP controller"
            placeholder="none"
            {...field('capwapController')}
            error={ipv6(values.capwapController)}
            hint="Access points that use CAPWAP find their controller by this address."
          />
        </Columns>
      </OptionalFieldset>
      <OptionalFieldset
        legend="Rarely needed"
        empty={isEmpty(
          values,
          'timeZone',
          'refreshTime',
          'nisServers',
          'nisDomain',
          'nisplusServers',
          'nisplusDomain',
        )}
      >
        <Columns>
          <SuggestField
            label="Time zone"
            placeholder="none"
            suggestions={TIME_ZONES}
            limit={50}
            {...field('timeZone')}
            hint="Older versions of VyOS don't have this option."
          />
          <TextField
            label="Ask again after (seconds)"
            inputMode="numeric"
            placeholder="automatic"
            {...field('refreshTime')}
            error={numberError(values.refreshTime, 1, 4294967295)}
            hint="For devices that only get settings here, and their address from router advertisements."
          />
          <ListField label="NIS servers" placeholder="none" {...field('nisServers')} check={ipv6} />
          <TextField
            label="NIS domain"
            placeholder="none"
            {...field('nisDomain')}
            error={dhcpNameError(values.nisDomain)}
          />
          <ListField label="NIS+ servers" placeholder="none" {...field('nisplusServers')} check={ipv6} />
          <TextField
            label="NIS+ domain"
            placeholder="none"
            {...field('nisplusDomain')}
            error={dhcpNameError(values.nisplusDomain)}
          />
        </Columns>
      </OptionalFieldset>
    </>
  )
}
