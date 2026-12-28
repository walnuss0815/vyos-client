import { Fieldset, SimpleGrid, Stack } from '@mantine/core'
import {
  dnsNameError,
  nextHostId,
  recordTextError,
  type DnsRecordType,
  type DnsRecordValues,
} from '../../lib/dnsRecordForm'
import { ipAddressError, numberError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import { nextRuleNumber } from '../../lib/ruleNumbers'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import SecretField from '../SecretField'
import SuggestField from '../SuggestField'
import TextField from '../TextField'

interface DnsRecordFieldsProps extends FormState<DnsRecordValues> {
  type: DnsRecordType
  /** Complete names that have an address. */
  hostNames: string[]
  /** The full config path of a text that the app doesn't show. */
  maskedPath?: string[]
}

/** What a record of a certain type answers. */
export default function DnsRecordFields({ type, hostNames, maskedPath, ...form }: DnsRecordFieldsProps) {
  const { values, submitted } = form
  const field = fieldOf(form)
  // VyOS doesn't look at what is missing in a disabled record.
  const isRequired = submitted && !values.disabled

  switch (type) {
    case 'a':
    case 'aaaa': {
      const family = type === 'a' ? 'IPv4' : 'IPv6'
      const other = type === 'a' ? 'AAAA' : 'A'
      return (
        <ListField
          label="Addresses"
          required
          placeholder={type === 'a' ? '192.168.1.10' : 'fd00::10'}
          {...field('values')}
          check={(value) =>
            ipAddressError(value) ??
            (ipAddressError(value, family) && `Enter an ${family} address, or choose the type ${other}.`)
          }
          error={isRequired && values.values.length === 0 && 'Enter an address.'}
        />
      )
    }
    case 'cname':
    case 'ptr':
      return (
        <SuggestField
          label="Target"
          required
          placeholder="nas.example.com"
          suggestions={hostNames}
          {...field('value')}
          error={dnsNameError(values.value) ?? (isRequired && !values.value.trim() && 'Enter a name.')}
          hint="The complete name, with its domain."
        />
      )
    case 'ns':
      return (
        <ListField
          label="Name servers"
          required
          placeholder="ns1.example.com"
          suggestions={hostNames}
          {...field('values')}
          check={dnsNameError}
          error={isRequired && values.values.length === 0 && 'Enter a name.'}
          hint="Complete names, with their domain."
        />
      )
    case 'txt':
    case 'spf':
      if (maskedPath) {
        return (
          <SecretField
            label="New text"
            required
            readable
            // With several, only the first would be shown.
            revealable={values.values.length === 1}
            description={
              values.values.length > 1 && `Replaces all ${values.values.length} texts. The app can't show them.`
            }
            {...field('newText')}
            isSet
            path={maskedPath}
            error={recordTextError(values.newText ?? '')}
            hint="The app hides texts of names that look like a secret, such as those with key or auth. A new one replaces all of them."
          />
        )
      }
      return type === 'txt' ? (
        <ListField
          label="Texts"
          required
          commas
          {...field('values')}
          check={recordTextError}
          error={isRequired && values.values.length === 0 && 'Enter a text.'}
          hint="Press Enter to add another one."
        />
      ) : (
        <TextField
          label="Text"
          required
          placeholder="v=spf1 mx -all"
          {...field('value')}
          error={recordTextError(values.value) ?? (isRequired && !values.value.trim() && 'Enter a text.')}
        />
      )
    case 'mx':
      return <MailServersField {...form} isRequired={isRequired} />
    case 'srv':
      return <HostsField {...form} hostNames={hostNames} isRequired={isRequired} />
    case 'naptr':
      return <RulesField {...form} isRequired={isRequired} />
  }
}

type EntriesProps = FormState<DnsRecordValues> & { isRequired: boolean }

function MailServersField({ values, update, submitted, isRequired }: EntriesProps) {
  return (
    <EntriesField
      legend="Mail servers"
      entryName="mail server"
      entries={values.mailServers}
      onChange={(mailServers) => update('mailServers', mailServers)}
      blank={() => ({ host: '', priority: '' })}
      error={isRequired && values.mailServers.length === 0 && 'Add at least one mail server.'}
    >
      {({ host, priority }, change, isNew) => (
        <SimpleGrid cols={2} spacing="xs">
          <EntryNameField
            names={values.mailServers.map((server) => server.host)}
            value={host}
            onChange={(host) => change({ host })}
            isNew={isNew}
            submitted={submitted}
            placeholder="mail.example.com"
            check={dnsNameError}
            hint="The complete name, with its domain."
          />
          <TextField
            label="Priority"
            inputMode="numeric"
            placeholder="10"
            value={priority}
            onChange={(priority) => change({ priority })}
            error={numberError(priority, 1, 999)}
            hint="The server with the lowest number is tried first."
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}

function HostsField({ values, update, hostNames, isRequired }: EntriesProps & { hostNames: string[] }) {
  return (
    <EntriesField
      legend="Servers"
      entryName="server"
      entries={values.hosts}
      onChange={(hosts) => update('hosts', hosts)}
      blank={() => ({ id: nextHostId(values.hosts), host: '', port: '', priority: '', weight: '' })}
      error={isRequired && values.hosts.length === 0 && 'Add at least one server.'}
    >
      {({ host, port, priority, weight }, change) => (
        <SimpleGrid cols={2} spacing="xs">
          <SuggestField
            label="Name"
            required
            placeholder="sip.example.com"
            suggestions={hostNames}
            value={host}
            onChange={(host) => change({ host })}
            error={dnsNameError(host) ?? (isRequired && !host.trim() && 'Enter a name.')}
            hint="The complete name, with its domain."
          />
          <TextField
            label="Port"
            required
            inputMode="numeric"
            placeholder="5060"
            value={port}
            onChange={(port) => change({ port })}
            error={numberError(port, 0, 65535) ?? (isRequired && !port.trim() && 'Enter a port.')}
          />
          <TextField
            label="Priority"
            inputMode="numeric"
            placeholder="10"
            value={priority}
            onChange={(priority) => change({ priority })}
            error={numberError(priority, 0, 65535)}
            hint="The server with the lowest number is tried first."
          />
          <TextField
            label="Weight"
            inputMode="numeric"
            placeholder="0"
            value={weight}
            onChange={(weight) => change({ weight })}
            error={numberError(weight, 0, 65535)}
            hint="Among servers with the same priority, one with a higher number is used more often."
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}

function RulesField({ values, update, submitted }: EntriesProps) {
  return (
    <EntriesField
      legend="Rules"
      entryName="rule"
      entries={values.rules}
      onChange={(rules) => update('rules', rules)}
      blank={() => ({
        number: nextRuleNumber(values.rules),
        service: '',
        replacement: '',
        regexp: '',
        order: '',
        preference: '',
        lookupSrv: false,
        lookupA: false,
        resolveUri: false,
        protocolSpecific: false,
      })}
      error={submitted && !values.disabled && values.rules.length === 0 && 'Add at least one rule.'}
    >
      {(rule, change) => {
        const flag = (key: 'lookupSrv' | 'lookupA' | 'resolveUri' | 'protocolSpecific') => ({
          value: rule[key],
          onChange: (value: boolean) => change({ [key]: value }),
        })
        return (
          <Stack gap="xs">
            <SimpleGrid cols={2} spacing="xs">
              <TextField
                label="Service"
                required
                placeholder="SIP+D2U"
                value={rule.service}
                onChange={(service) => change({ service })}
                error={serviceError(rule.service) ?? (submitted && !rule.service.trim() && 'Enter a service.')}
              />
              <TextField
                label="Replacement"
                required
                placeholder="_sip._udp.example.com"
                value={rule.replacement}
                onChange={(replacement) => change({ replacement })}
                error={dnsNameError(rule.replacement) ?? (submitted && !rule.replacement.trim() && 'Enter a name.')}
                hint="The complete name to look up next. VyOS also needs one if there is a pattern."
              />
              <TextField
                label="Order"
                inputMode="numeric"
                placeholder={rule.number}
                value={rule.order}
                onChange={(order) => change({ order })}
                error={numberError(rule.order, 0, 65535)}
                hint="The rule with the lowest number is used first."
              />
              <TextField
                label="Preference"
                inputMode="numeric"
                placeholder="0"
                value={rule.preference}
                onChange={(preference) => change({ preference })}
                error={numberError(rule.preference, 0, 65535)}
                hint="Decides between rules with the same order, the lowest number first."
              />
            </SimpleGrid>
            <TextField
              label="Pattern"
              placeholder="!^.*$!sip:info@example.com!"
              value={rule.regexp}
              onChange={(regexp) => change({ regexp })}
              error={recordTextError(rule.regexp)}
              hint="Turns what was looked up into an address, as a regular expression. Write \\ for each backslash."
            />
            <Fieldset legend="What comes next">
              <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                <CheckField label="An SRV record (S)" {...flag('lookupSrv')} />
                <CheckField label="An address (A)" {...flag('lookupA')} />
                <CheckField label="The result of the pattern (U)" {...flag('resolveUri')} />
                <CheckField label="The protocol decides (P)" {...flag('protocolSpecific')} />
              </SimpleGrid>
            </Fieldset>
          </Stack>
        )
      }}
    </EntriesField>
  )
}

function serviceError(input: string) {
  const service = input.trim()
  if (service && !/^[a-z][a-z0-9]{0,31}(\+[a-z][a-z0-9]{0,31})?$/i.test(service)) return 'Enter a service like SIP+D2U.'
}
