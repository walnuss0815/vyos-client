import { SimpleGrid, Stack } from '@mantine/core'
import { descriptionError, numberError } from '../../lib/fieldChecks'
import { missingError } from '../../lib/formFields'
import {
  haproxyPathError,
  newHaproxyRule,
  type HaproxyHeader,
  type HaproxyLog,
  type HaproxyRule,
} from '../../lib/loadBalancingHaproxyForm'
import { nextRuleNumber } from '../../lib/ruleNumbers'
import CheckField from '../CheckField'
import EntriesField from '../EntriesField'
import EntryNameField from '../EntryNameField'
import ListField from '../ListField'
import SelectField from '../SelectField'
import TextField from '../TextField'

const FACILITIES = [
  ...['auth', 'cron', 'daemon', 'kern', 'lpr', 'mail', 'news', 'syslog', 'user', 'uucp'],
  ...['local0', 'local1', 'local2', 'local3', 'local4', 'local5', 'local6', 'local7'],
]
const LEVELS = ['emerg', 'alert', 'crit', 'err', 'warning', 'notice', 'info', 'debug']

interface ListProps<E> {
  value: E[]
  onChange: (value: E[]) => void
  submitted: boolean
}

export function LogsField({ value, onChange, submitted }: ListProps<HaproxyLog>) {
  return (
    <EntriesField
      legend="Log"
      entryName="log"
      entries={value}
      onChange={onChange}
      blank={() => ({ facility: '', level: '' })}
    >
      {(log, change, isNew) => {
        const isTwice = value.filter(({ facility }) => facility === log.facility).length > 1
        return (
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <SelectField
              label="Facility"
              required={isNew}
              locked={!isNew}
              options={FACILITIES}
              empty="Choose a facility"
              value={log.facility}
              onChange={(facility) => change({ facility })}
              error={log.facility ? isTwice && 'Already in the list. Enter another one.' : submitted && 'Choose a facility.'}
              hint="The category under which the messages are in the system log."
            />
            <SelectField
              label="Level"
              options={LEVELS}
              empty="Default (err)"
              value={log.level}
              onChange={(level) => change({ level })}
              hint="Logs messages of this level and more important ones. Each request has the level info."
            />
          </SimpleGrid>
        )
      }}
    </EntriesField>
  )
}

export function HeadersField({ value, onChange, submitted, usesTcp }: ListProps<HaproxyHeader> & { usesTcp: boolean }) {
  return (
    <EntriesField
      legend="Response headers"
      entryName="header"
      entries={value}
      onChange={onChange}
      blank={() => ({ name: '', value: '' })}
      error={usesTcp && value.length > 0 && 'Only possible in http mode.'}
    >
      {(header, change, isNew) => (
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <EntryNameField
            names={value.map(({ name }) => name)}
            value={header.name}
            onChange={(name) => change({ name })}
            isNew={isNew}
            submitted={submitted}
            placeholder="X-Frame-Options"
            check={(name) => !/^[-a-zA-Z]+$/.test(name) && 'Use only letters and -.'}
          />
          <TextField
            label="Value"
            required
            placeholder="DENY"
            value={header.value}
            onChange={(value) => change({ value })}
            error={
              (submitted && !header.value.trim() && 'Enter a value.') ||
              (/[^ -~]/.test(header.value) && 'Use only letters without accents, digits and signs.') ||
              descriptionError(header.value)
            }
          />
        </SimpleGrid>
      )}
    </EntriesField>
  )
}

interface RulesFieldProps extends ListProps<HaproxyRule> {
  /** What the rules choose between. */
  kind: 'backend' | 'server'
  targets: string[]
  /** What is wrong with a target, apart from that it doesn't exist. */
  checkTarget?: (target: string) => string | undefined
}

export function RulesField({ value, onChange, submitted, kind, targets, checkTarget }: RulesFieldProps) {
  return (
    <EntriesField
      legend="Rules, in the order of their numbers"
      entryName="rule"
      entries={value}
      onChange={onChange}
      blank={() => newHaproxyRule(nextRuleNumber(value))}
    >
      {(rule, change, isNew) => {
        const field = <K extends keyof HaproxyRule>(key: K) => ({
          value: rule[key],
          onChange: (next: HaproxyRule[K]) => change({ [key]: next }),
        })
        const hasMatch = [rule.domains, rule.pathBegin, rule.pathEnd, rule.pathExact].some((list) => list.length > 0)
        const target = rule.target.trim()

        return (
          <Stack gap="xs">
            <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
              <EntryNameField
                label="Number"
                names={value.map(({ number }) => number)}
                {...field('number')}
                isNew={isNew}
                submitted={submitted}
                placeholder="10"
                check={(number) => numberError(number, 1, 10000)}
              />
              <SelectField
                label={kind === 'backend' ? 'Backend' : 'Server'}
                options={targets}
                empty={kind === 'backend' ? 'Default' : 'Any'}
                {...field('target')}
                error={missingError(target, targets, kind) || (target && checkTarget?.(target))}
                hint={
                  kind === 'backend'
                    ? 'Where requests go that match a domain or a path below.'
                    : 'Where requests go that match a domain below. Paths are only used for the redirect.'
                }
              />
              <ListField
                label="Domains"
                placeholder="www.example.com"
                {...field('domains')}
                check={(domain) =>
                  /^[A-Za-z0-9][-.A-Za-z0-9]*$/.test(domain) ? undefined : 'Enter a domain like www.example.com.'
                }
                error={
                  submitted && !hasMatch && (target || rule.redirect) && "Enter a domain or a path. HAProxy doesn't start without."
                }
              />
              <SelectField
                label="Find the domain"
                options={['req-ssl-sni', 'ssl-fc-sni', 'ssl-fc-sni-end']}
                empty="In the HTTP request"
                {...field('sslMatch')}
                hint="req-ssl-sni reads it from encrypted connections that are passed on in tcp mode. ssl-fc-sni is for connections that HAProxy decrypts, and ssl-fc-sni-end compares only the end."
              />
              <ListField label="Path starts with" placeholder="/images" {...field('pathBegin')} check={haproxyPathError} />
              <ListField label="Path ends with" placeholder="/index.html" {...field('pathEnd')} check={haproxyPathError} />
              <ListField
                label="Path is exactly"
                placeholder="/login"
                {...field('pathExact')}
                check={(path) => (kind === 'server' && path === '/' ? undefined : haproxyPathError(path))}
              />
              <TextField
                label="Redirect to"
                placeholder="no redirect"
                {...field('redirect')}
                error={rule.redirect.trim() && haproxyPathError(rule.redirect.trim())}
                hint="Sends the browser to this path."
              />
            </SimpleGrid>
            <CheckField label="Match all subdomains instead" {...field('wildcard')} />
          </Stack>
        )
      }}
    </EntriesField>
  )
}
