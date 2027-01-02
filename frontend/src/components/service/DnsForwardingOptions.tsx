import { Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import { useNat64Rules } from '../../hooks/useNat64Rules'
import { cidrError, domainError, hiddenLoginError, networkError, numberError, prefixError } from '../../lib/fieldChecks'
import { fieldOf, keptEntries, type FormState, type HasField } from '../../lib/formFields'
import { isSamePrefix } from '../../lib/nat64Form'
import {
  blankCachedZone,
  NXDOMAIN_MODES,
  ZONE_CHECKS,
  type CachedZone,
  type DnsForwardingValues,
} from '../../lib/serviceDnsForwardingForm'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'

const withoutNot = (value: string) => value.replace(/^!/, '')

type FormWithZones = FormState<DnsForwardingValues> & { savedZones: CachedZone[] }

/** The rare options of DNS forwarding. */
export default function DnsForwardingOptions({ savedZones, ...form }: FormWithZones) {
  return (
    <>
      <CacheFields {...form} />
      <ServerFields {...form} />
      <Dns64Field {...form} />
      <ClientSubnetFields {...form} />
      <ZonesField {...form} savedZones={savedZones} />
    </>
  )
}

function CacheFields(form: FormState<DnsForwardingValues>) {
  const { minimumTtl, refreshPercent, staleExtensions, belowMissing } = form.values
  const field = fieldOf(form)

  return (
    <OptionalFieldset
      legend="Age of answers"
      empty={[minimumTtl, refreshPercent, staleExtensions, belowMissing].every((text) => text === '')}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Remember at least (seconds)"
          inputMode="numeric"
          placeholder="1"
          {...field('minimumTtl')}
          error={numberError(minimumTtl, 0, 2147483647)}
          hint="Also for answers that should be forgotten earlier. With a high number, devices get old addresses."
        />
        <TextField
          label="Renew early (percent)"
          inputMode="numeric"
          placeholder="0"
          {...field('refreshPercent')}
          error={numberError(refreshPercent, 0, 100)}
          hint="Asks again when less than this part of the time is left, so that names in use are always answered at once. 0 switches it off."
        />
        <TextField
          label="Use expired answers (times 30 seconds)"
          inputMode="numeric"
          placeholder="0"
          {...field('staleExtensions')}
          error={numberError(staleExtensions, 0, 65535)}
          hint="How long an expired answer is still used while no name server can be reached: 120 is an hour, 0 switches it off."
        />
        <SelectField
          label="Names below a missing one"
          options={NXDOMAIN_MODES}
          empty="Default (dnssec)"
          {...field('belowMissing')}
          hint="If example.com doesn't exist, www.example.com doesn't either, and the router needn't ask. dnssec does that only if the answer is signed."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}

function ServerFields(form: FormState<DnsForwardingValues>) {
  const { timeout, neverAsk, alwaysRetry, securityPollDomain } = form.values
  const field = fieldOf(form)

  return (
    <OptionalFieldset
      legend="Contact with other servers"
      empty={!timeout && !securityPollDomain && neverAsk.length === 0 && alwaysRetry.length === 0}
    >
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <TextField
          label="Wait for an answer (milliseconds)"
          inputMode="numeric"
          placeholder="1500"
          {...field('timeout')}
          error={numberError(timeout, 10, 60000)}
        />
        <ListField
          label="Never ask"
          placeholder="only private networks"
          {...field('neverAsk')}
          check={(value) => networkError(withoutNot(value))}
          hint="Servers that the router doesn't ask, besides private networks. With ! in front, a server is asked anyway: only do that for your own."
        />
        <ListField
          label="Always try again"
          placeholder="none"
          {...field('alwaysRetry')}
          check={networkError}
          hint="Servers that are asked again at once after an error. Others get a break."
        />
        <TextField
          label="Domain for security notices"
          placeholder="off"
          {...field('securityPollDomain')}
          error={domainError(securityPollDomain)}
          hint="Asks there whether the DNS software has known vulnerabilities, for example secpoll.powerdns.com. VyOS repairs some of them without a new version number, so the answer can be wrong."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}

function Dns64Field(form: FormState<DnsForwardingValues>) {
  const { dns64Prefix } = form.values
  const prefix = dns64Prefix.trim()
  const { rules, loaded } = useNat64Rules()
  const isTranslated = keptEntries(rules).some((rule) => !rule.disabled && isSamePrefix(rule.prefix, prefix))

  return (
    <OptionalFieldset legend="Devices with only IPv6 (DNS64)" empty={dns64Prefix === ''}>
      <TextField
        label="Prefix"
        placeholder="64:ff9b::/96"
        {...fieldOf(form)('dns64Prefix')}
        error={prefix && (prefixError(prefix, true) ?? (!prefix.endsWith('/96') && 'Enter a prefix with the length /96.'))}
        hint="Names that only have an IPv4 address get an IPv6 address from this prefix. It needs NAT64 with the same prefix."
      />
      {prefix && loaded && !isTranslated && (
        <Text size="xs" mt={4} c="yellow">
          No active NAT64 rule has this prefix, so the addresses lead nowhere unless another router translates them. Add it
          under{' '}
          <Anchor component={Link} to="/nat/nat64" inherit>
            NAT &gt; NAT64
          </Anchor>
          .
        </Text>
      )}
    </OptionalFieldset>
  )
}

function ClientSubnetFields(form: FormState<DnsForwardingValues>) {
  const { subnetReceivers, subnetClients, subnetBits } = form.values
  const field = fieldOf(form)

  return (
    <OptionalFieldset
      legend="Client subnet (EDNS)"
      empty={subnetReceivers.length === 0 && subnetClients.length === 0 && !subnetBits}
    >
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <ListField
          label="Servers or domains"
          placeholder="none"
          {...field('subnetReceivers')}
          hint="These learn a part of the address of the device that asks, so that they can answer with a server nearby. Others don't get it."
        />
        <ListField
          label="Devices in"
          placeholder="public networks"
          {...field('subnetClients')}
          check={(value) => prefixError(withoutNot(value), value.includes(':'))}
          hint="Only for devices in these networks, or with ! in front, for all but those."
        />
        <TextField
          label="Bits of IPv4 addresses"
          inputMode="numeric"
          placeholder="24"
          {...field('subnetBits')}
          error={numberError(subnetBits, 0, 32)}
          hint="How much of the address is passed on. 32 is the complete one."
        />
      </SimpleGrid>
    </OptionalFieldset>
  )
}

function ZonesField({ values, update, submitted, hasField, savedZones }: FormWithZones) {
  const { zones } = values

  return (
    <OptionalFieldset legend="Zones to load completely" empty={zones.length === 0}>
      <EntriesField
        legend="Zones"
        entryName="zone"
        entries={zones}
        onChange={(zones) => update('zones', zones)}
        blank={blankCachedZone}
        hidden={!hasField(values, 'zones')}
      >
        {(zone, change, isNew) => (
          <ZoneFields
            zone={zone}
            savedUrl={savedZones.find(({ name }) => name === zone.name)?.url}
            change={change}
            isNew={isNew}
            names={zones.map(({ name }) => name)}
            submitted={submitted}
            hasField={hasField}
          />
        )}
      </EntriesField>
    </OptionalFieldset>
  )
}

interface ZoneFieldsProps {
  zone: CachedZone
  savedUrl: string | undefined
  change: (values: Partial<CachedZone>) => void
  isNew: boolean
  names: string[]
  submitted: boolean
  hasField: HasField
}

function ZoneFields({ zone, savedUrl, change, isNew, names, submitted, hasField }: ZoneFieldsProps) {
  const field = fieldOf<CachedZone>({ values: zone, update: (key, value) => change({ [key]: value }), hasField })
  const url = zone.url.trim()
  const server = zone.server.trim()

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="xs">
        <EntryNameField
          label="Domain"
          names={names}
          {...field('name')}
          isNew={isNew}
          submitted={submitted}
          placeholder="example.org"
          check={domainError}
          hint="The router remembers all names of this domain, so it doesn't have to ask for each."
        />
        <TextField
          label="From a web address"
          placeholder="https://example.org/zone.txt"
          {...field('url')}
          error={
            hiddenLoginError(url, savedUrl) ||
            (url && !/^https?:\/\/\S+$/.test(url) && 'Enter an address with http:// or https://.') ||
            (submitted && !url && !server && 'Enter this or a DNS server.')
          }
          hint="Of a zone file. Only a login is hidden, as in https://user:password@example.org/zone.txt, and no other key."
        />
        <TextField
          label="Or from a DNS server"
          placeholder="192.0.2.53"
          {...field('server')}
          error={(server && (server.includes('/') || cidrError(server)) && 'Enter an address.') || (url && server && 'Only one of both is possible.')}
          hint="It has to allow the router to copy the zone (AXFR)."
        />
        <SelectField
          label="Signatures"
          options={ZONE_CHECKS}
          empty="Default (validate)"
          {...field('dnssec')}
          hint="DNSSEC: validate refuses a zone with wrong signatures, and require also one without any."
        />
        <SelectField
          label="Checksum"
          options={ZONE_CHECKS}
          empty="Default (validate)"
          {...field('zonemd')}
          hint="ZONEMD: validate refuses a zone with a wrong checksum, and require also one without any."
        />
        <TextField
          label="Largest size in MB"
          inputMode="numeric"
          placeholder="0"
          {...field('maxSize')}
          error={numberError(zone.maxSize, 0, 1024)}
          hint="0 means no limit."
        />
        <TextField
          label="Load again after (seconds)"
          inputMode="numeric"
          placeholder={zone.onlyAtStart ? 'never' : '86400'}
          disabled={zone.onlyAtStart}
          {...field('interval')}
          error={!zone.onlyAtStart && numberError(zone.interval, 0, 31536000)}
        />
        <TextField
          label="After an error (seconds)"
          inputMode="numeric"
          placeholder="60"
          {...field('retryInterval')}
          error={numberError(zone.retryInterval, 1, 86400)}
        />
        <TextField
          label="Give up after (seconds)"
          inputMode="numeric"
          placeholder="20"
          {...field('timeout')}
          error={numberError(zone.timeout, 1, 3600)}
        />
      </SimpleGrid>
      <CheckField
        label="Load only when the service starts or its settings change"
        value={zone.onlyAtStart}
        onChange={(onlyAtStart) => change({ onlyAtStart, ...(onlyAtStart && { interval: '' }) })}
      />
    </Stack>
  )
}
