import { SimpleGrid, Stack } from '@mantine/core'
import { DNS_NAME_MODES, type DnsUpdateValues } from '../../lib/dhcpDnsUpdateForm'
import { textError } from '../../lib/dhcpOptions'
import { domainError, numberError } from '../../lib/fieldChecks'
import OptionalFieldset from '../OptionalFieldset'
import SelectField from '../SelectField'
import TextField from '../TextField'

const ON_OFF = ['enable', 'disable']

interface DnsUpdateFieldsProps {
  values: DnsUpdateValues
  onChange: (values: Partial<DnsUpdateValues>) => void
  /** Where the settings come from that are not set here, such as "as for the
   * network". For the whole server, VyOS has defaults. */
  inherited?: string
}

/** Which names the DHCP server sends to a DNS server, and how. */
export default function DnsUpdateFields({ values, onChange, inherited }: DnsUpdateFieldsProps) {
  const field = <K extends keyof DnsUpdateValues>(key: K) => ({
    value: values[key],
    onChange: (value: string) => onChange({ [key]: value }),
  })
  const empty = (standard: string) => inherited ?? `Default (${standard})`

  return (
    <Stack gap="xs">
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
        <SelectField label="Send updates" options={ON_OFF} empty={empty('enable')} {...field('dnsSend')} />
        <TextField
          label="Domain for the names"
          placeholder={inherited ?? 'none'}
          {...field('dnsSuffix')}
          error={domainError(values.dnsSuffix)}
          hint="Completes a name like laptop to laptop.lan.example.com. Without it, most names fit no zone and are not sent."
        />
        <SelectField
          label="Make up names"
          options={DNS_NAME_MODES}
          empty={empty('never')}
          {...field('dnsReplaceNames')}
          hint="A made-up name has the prefix and the address, like dev-192-0-2-10. when-not-present does so for devices without a name, when-present only for those with one, and always for all."
        />
        <TextField
          label="Prefix of made-up names"
          placeholder={inherited ?? 'myhost'}
          {...field('dnsNamePrefix')}
          error={domainError(values.dnsNamePrefix)}
        />
      </SimpleGrid>
      <OptionalFieldset
        legend="More options"
        empty={
          !(
            values.dnsTtlPercent ||
            values.dnsOnRenew ||
            values.dnsConflicts ||
            values.dnsOverrideClient ||
            values.dnsOverrideNoUpdate ||
            values.dnsBadCharacters ||
            values.dnsReplacement
          )
        }
      >
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <TextField
            label="Lifetime of records (%)"
            inputMode="numeric"
            placeholder={inherited ?? 'automatic'}
            {...field('dnsTtlPercent')}
            error={numberError(values.dnsTtlPercent, 1, 100)}
            hint="How long others remember a name, as a part of the lease time."
          />
          <SelectField
            label="Send again on renewal"
            options={ON_OFF}
            empty={empty('disable')}
            {...field('dnsOnRenew')}
            hint="Also sends a name that hasn't changed when the device renews its lease. Brings back records that the DNS server has lost."
          />
          <SelectField
            label="Protect names of others"
            options={ON_OFF}
            empty={empty('enable')}
            {...field('dnsConflicts')}
            hint="A device can't take over a name that already belongs to another. With disable, the last one wins."
          />
          <SelectField
            label="Also update for devices that do it themselves"
            options={ON_OFF}
            empty={empty('disable')}
            {...field('dnsOverrideClient')}
          />
          <SelectField
            label="Also update for devices that want no update"
            options={ON_OFF}
            empty={empty('disable')}
            {...field('dnsOverrideNoUpdate')}
          />
          <TextField
            label="Invalid characters"
            placeholder={inherited ?? '[^A-Za-z0-9.-]'}
            {...field('dnsBadCharacters')}
            error={textError(values.dnsBadCharacters)}
            hint="A regular expression for the characters of a name that are replaced."
          />
          <TextField
            label="Replace them with"
            placeholder={inherited ?? 'nothing'}
            {...field('dnsReplacement')}
            error={textError(values.dnsReplacement)}
          />
        </SimpleGrid>
      </OptionalFieldset>
    </Stack>
  )
}
