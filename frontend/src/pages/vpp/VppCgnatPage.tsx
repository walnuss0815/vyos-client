import { Alert, Anchor, SimpleGrid, Stack, Text } from '@mantine/core'
import { Link } from 'react-router-dom'
import type { Column } from '../../components/DataTable'
import EntryDrawer from '../../components/EntryDrawer'
import EntryList from '../../components/EntryList'
import ServiceSwitch from '../../components/ServiceSwitch'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { ExclusionList, NatSidesFields, NatTimeoutFields } from '../../components/vpp/NatFields'
import { nextNumber, numberColumn, ruleNumberProps } from '../../components/vpp/natRows'
import { useConnectionWarnings } from '../../hooks/useConnectionWarnings'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { useVpp } from '../../hooks/useVpp'
import { descriptionError, prefixError } from '../../lib/fieldChecks'
import { fieldOf } from '../../lib/formFields'
import {
  blankCgnatRule,
  cgnatPath,
  cgnatRuleToOps,
  cgnatToOps,
  parseCgnat,
  parseCgnatRules,
  parseExclusions,
  type Cgnat,
  type CgnatRule,
} from '../../lib/vppNatForm'

const columns: Column<CgnatRule>[] = [
  numberColumn(),
  { label: 'Inside', render: ({ insidePrefix }) => insidePrefix, mono: true },
  { label: 'Outside', render: ({ outsidePrefix }) => outsidePrefix, mono: true },
  { label: 'Description', render: ({ description }) => description },
]

export default function VppCgnatPage() {
  const { node, rows } = useVpp()
  const { connection } = useConnectionWarnings(useQueuedConfig('interfaces').data?.data)
  const cgnat = node(parseCgnat, cgnatPath())
  const rules = rows(parseCgnatRules, ({ name }) => cgnatPath('rule', name))
  const exclusions = rows(
    (vpp) => parseExclusions(vpp, 'cgnat'),
    ({ name }) => cgnatPath('exclude', 'rule', name),
  )

  const form = (onClose?: () => void) => (
    <SettingsForm<Cgnat> target="CGNAT" saved={cgnat} committed={cgnat.committed} toOps={cgnatToOps} onClose={onClose}>
      {(form) => {
        const both = [...form.values.inside, ...form.values.outside]
        const own = both.map(connection).find(Boolean)
        return (
          <Stack gap="sm">
            {both.length > 0 && (
              <Alert color={own ? 'red' : 'yellow'} py="xs" title={own ? 'You will lose access' : undefined}>
                {own && `${own} `}
                The router itself can&apos;t be reached through {new Intl.ListFormat('en').format(both)} anymore, from
                neither side. Keep another interface for this app and SSH.
              </Alert>
            )}
            <NatSidesFields
              form={form}
              exclusive
              hints={{
                inside: "Where the customers are. NAT44 can't use the same interfaces.",
                outside: 'Where the internet is.',
              }}
            />
            <NatTimeoutFields form={form} />
          </Stack>
        )
      }}
    </SettingsForm>
  )

  return (
    <Stack gap="lg">
      <Text size="sm">
        For providers with many customers behind few IPv4 addresses. Each inside address always gets the same outside
        address and range of ports, so nothing has to be logged to tell later who used it. For your own network, use NAT44. Without VPP, use{' '}
        <Anchor component={Link} to="/nat/cgnat" inherit>
          NAT &gt; CGNAT
        </Anchor>
        .
      </Text>
      <ServiceSwitch name="CGNAT" path={cgnatPath()} service={cgnat} start={form}>
        {form()}
      </ServiceSwitch>
      <div>
        <EntryList
          title="Rules"
          help="Which inside addresses share which outside addresses. The fewer outside addresses, the fewer ports for each customer."
          noun="rule"
          area="CGNAT"
          rows={rules}
          path={(name) => cgnatPath('rule', name)}
          columns={columns}
          form={(entry, onClose) => (
            <EntryDrawer
              noun="rule"
              area="CGNAT"
              entry={entry}
              blank={blankCgnatRule(nextNumber(rules))}
              {...ruleNumberProps(rules)}
              toOps={cgnatRuleToOps}
              onClose={onClose}
            >
              {(form) => {
                const { values, submitted } = form
                const field = fieldOf(form)
                const error = (prefix: string) =>
                  prefix.trim() ? prefixError(prefix, false) : submitted && 'Enter a prefix.'
                return (
                  <>
                    <SimpleGrid cols={2} spacing="xs">
                      <TextField
                        label="Inside addresses"
                        required
                        placeholder="100.64.0.0/16"
                        {...field('insidePrefix')}
                        error={error(values.insidePrefix)}
                      />
                      <TextField
                        label="Outside addresses"
                        required
                        placeholder="198.51.100.0/28"
                        {...field('outsidePrefix')}
                        error={error(values.outsidePrefix)}
                      />
                    </SimpleGrid>
                    <TextField label="Description" {...field('description')} error={descriptionError(values.description)} />
                  </>
                )
              }}
            </EntryDrawer>
          )}
        />
        <ExclusionList area="CGNAT" rows={exclusions} path={cgnatPath('exclude', 'rule')} />
      </div>
    </Stack>
  )
}
