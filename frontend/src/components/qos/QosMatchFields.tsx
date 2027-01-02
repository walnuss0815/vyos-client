import { SimpleGrid, Stack } from '@mantine/core'
import { useIsSince } from '../../hooks/useIsSince'
import { cidrError, descriptionError, ipv4Error, numberError } from '../../lib/fieldChecks'
import { fieldOf, missingError } from '../../lib/formFields'
import { BLANK_QOS_MATCH, hasIpConditions, type QosIpMatch, type QosMatch } from '../../lib/qosMatchForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import InterfaceField from '../InterfaceField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

const PROTOCOLS = ['tcp', 'udp', 'icmp', 'ipv6-icmp', 'gre', 'esp', 'ah']
const ETHER_PROTOCOLS = [
  ...['all', '802.1Q', '802_2', '802_3', 'aarp', 'aoe', 'arp', 'atalk', 'dec', 'ip', 'ipv6', 'ipx'],
  ...['lat', 'localtalk', 'rarp', 'snap', 'x25'],
]
const DSCP_NAMES = [
  ...['EF', 'AF11', 'AF12', 'AF13', 'AF21', 'AF22', 'AF23', 'AF31', 'AF32', 'AF33', 'AF41', 'AF42', 'AF43'],
  ...['CS1', 'CS2', 'CS3', 'CS4', 'CS5', 'CS6', 'CS7', 'default', 'reliability', 'throughput', 'lowdelay'],
  ...['priority', 'immediate', 'flash', 'flash-override', 'critical', 'internet', 'network'],
]

interface DscpFieldProps {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  hint?: string
}

export function DscpField(props: DscpFieldProps) {
  const value = props.value.trim()
  return (
    <SuggestField
      suggestions={DSCP_NAMES}
      error={!DSCP_NAMES.includes(value) && numberError(value, 0, 63) && 'Enter a number from 0 to 63 or a name like EF.'}
      {...props}
    />
  )
}

interface MatchGroupsFieldProps {
  value: string[]
  onChange: (value: string[]) => void
  /** The names of the groups that can be used. */
  names: string[]
}

export function MatchGroupsField({ value, onChange, names }: MatchGroupsFieldProps) {
  return (
    <ListField
      label="Match groups"
      placeholder={names.length > 0 ? 'none' : 'no match group yet'}
      suggestions={names}
      value={value}
      onChange={onChange}
      check={(name) => missingError(name, names, 'match group')}
      hint="Conditions that several classes can share, from the Match Groups tab."
    />
  )
}

interface MatchesFieldProps {
  value: QosMatch[]
  onChange: (value: QosMatch[]) => void
  submitted: boolean
  /** Match groups know fewer conditions. */
  inGroup?: boolean
}

export function MatchesField({ value, onChange, submitted, inGroup }: MatchesFieldProps) {
  const canFail = !useIsSince(2026, 11)
  return (
    <EntriesField
      legend="Matches"
      entryName="match"
      entries={value}
      onChange={onChange}
      blank={() => BLANK_QOS_MATCH}
    >
      {(match, change, isNew) => {
        const field = fieldOf({ values: match, update: (key, value) => change({ [key]: value }) })
        const usesIp = hasIpConditions(match.ip)
        const usesIpv6 = hasIpConditions(match.ipv6)
        const usesEther = !!(match.etherSource || match.etherDestination || match.etherProtocol)
        const mixError =
          (usesIp || usesIpv6 || usesEther) && "Can't be combined with addresses, protocols and the like. Add another match."

        return (
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <EntryNameField
                names={value.map(({ name }) => name)}
                {...field('name')}
                isNew={isNew}
                submitted={submitted}
                placeholder="voice"
                check={(name) => /^-|[\s/]/.test(name) && "Can't start with - or contain spaces and /."}
              />
              <TextField label="Description" {...field('description')} error={descriptionError(match.description)} />
            </SimpleGrid>
            <IpFields legend="IPv4" values={match.ip} onChange={(ip) => change({ ip })} />
            <IpFields
              legend="IPv6"
              values={match.ipv6}
              onChange={(ipv6) => change({ ipv6 })}
              error={usesIp && usesIpv6 && "IPv4 and IPv6 can't be combined. Add a match for each."}
            />
            <OptionalFieldset
              legend={inGroup ? 'VLAN and mark' : 'Interface, VLAN and mark'}
              empty={!match.interface && !match.vlan && !match.mark}
            >
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                {!inGroup && (
                  <InterfaceField
                    label="Inbound interface"
                    placeholder="any"
                    {...field('interface')}
                    error={match.interface && mixError}
                  />
                )}
                <TextField
                  label="VLAN"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('vlan')}
                  error={numberError(match.vlan, 0, 4095) ?? (match.vlan && mixError)}
                />
                <TextField
                  label="Firewall mark"
                  inputMode="numeric"
                  placeholder="any"
                  {...field('mark')}
                  error={numberError(match.mark, 0, 4294967295)}
                  hint="A number that a rule under Policy or Firewall gave the packet."
                />
              </SimpleGrid>
            </OptionalFieldset>
            {!inGroup && (
              <OptionalFieldset legend="Ethernet" empty={!usesEther}>
                <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                  <TextField
                    label="Source MAC address"
                    placeholder="any"
                    {...field('etherSource')}
                    error={macError(match.etherSource)}
                  />
                  <TextField
                    label="Destination MAC address"
                    placeholder="any"
                    {...field('etherDestination')}
                    error={macError(match.etherDestination)}
                  />
                  <SuggestField
                    label="Ethernet protocol"
                    placeholder="any"
                    suggestions={ETHER_PROTOCOLS}
                    {...field('etherProtocol')}
                    hint={
                      canFail
                        ? 'This version of VyOS can fail to commit this together with matches for other protocols.'
                        : undefined
                    }
                  />
                </SimpleGrid>
              </OptionalFieldset>
            )}
          </Stack>
        )
      }}
    </EntriesField>
  )
}

function macError(input: string) {
  const mac = input.trim()
  return mac && !/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac) && 'Enter an address like 02:00:00:12:34:56.'
}

function ipv6AddressError(input: string) {
  return cidrError(input) || (input.trim() && !input.includes(':')) ? 'Enter an address or a prefix like 2001:db8::/32.' : false
}

interface IpFieldsProps {
  legend: 'IPv4' | 'IPv6'
  values: QosIpMatch
  onChange: (values: QosIpMatch) => void
  /** What is wrong with the group as a whole. */
  error?: string | false
}

function IpFields({ legend, values, onChange, error }: IpFieldsProps) {
  const field = fieldOf({ values, update: (key, value) => onChange({ ...values, [key]: value }) })
  const addressError = legend === 'IPv4' ? ipv4Error : ipv6AddressError
  const example = legend === 'IPv4' ? '192.0.2.0/24' : '2001:db8::/32'

  return (
    <OptionalFieldset legend={legend} empty={!hasIpConditions(values)}>
      <Stack gap="xs">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Source address"
            placeholder={example}
            {...field('sourceAddress')}
            error={error || addressError(values.sourceAddress)}
          />
          <TextField
            label="Source port"
            inputMode="numeric"
            placeholder="any"
            {...field('sourcePort')}
            error={numberError(values.sourcePort, 1, 65535)}
          />
          <TextField
            label="Destination address"
            placeholder={example}
            {...field('destinationAddress')}
            error={addressError(values.destinationAddress)}
          />
          <TextField
            label="Destination port"
            inputMode="numeric"
            placeholder="any"
            {...field('destinationPort')}
            error={numberError(values.destinationPort, 1, 65535)}
          />
          <SuggestField label="Protocol" placeholder="any" suggestions={PROTOCOLS} {...field('protocol')} />
          <DscpField
            label="DSCP"
            placeholder="any"
            {...field('dscp')}
            hint="The priority that the sender gave the packet. Phones usually use EF."
          />
          <TextField
            label="Maximum length (bytes)"
            inputMode="numeric"
            placeholder="any"
            {...field('maxLength')}
            error={numberError(values.maxLength, 1, 65535)}
          />
        </SimpleGrid>
        <CheckField label="Only TCP packets with SYN" {...field('syn')} />
        <CheckField label="Only TCP packets with ACK" {...field('ack')} />
      </Stack>
    </OptionalFieldset>
  )
}
