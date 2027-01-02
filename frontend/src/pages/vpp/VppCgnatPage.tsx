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
import { formatBytes } from '../../lib/formatBytes'
import { fieldOf, keptEntries } from '../../lib/formFields'
import { heapBytes } from '../../lib/vppForm'
import {
  blankCgnatRule,
  cgnatMemory,
  cgnatMemoryError,
  cgnatPath,
  cgnatRuleToOps,
  cgnatSharingError,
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
  const { node, rows, settings } = useVpp()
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
                const heap = heapBytes(settings.heapSize)
                const others = keptEntries(rules)
                  .filter(({ name }) => name !== entry?.name)
                  .reduce((sum, { insidePrefix }) => sum + cgnatMemory(insidePrefix), 0)
                const memory = cgnatMemory(values.insidePrefix)
                const memoryError = cgnatMemoryError(values.insidePrefix, others, heap)
                const error = (prefix: string) =>
                  prefix.trim() ? prefixError(prefix, false) : submitted && 'Enter a prefix.'
                return (
                  <>
                    <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                      <TextField
                        label="Inside addresses"
                        required
                        placeholder="100.64.0.0/22"
                        {...field('insidePrefix')}
                        error={error(values.insidePrefix) || memoryError}
                      />
                      <TextField
                        label="Outside addresses"
                        required
                        placeholder="198.51.100.0/28"
                        {...field('outsidePrefix')}
                        error={error(values.outsidePrefix) || cgnatSharingError(values)}
                      />
                    </SimpleGrid>
                    {memory > 0 && !memoryError && (
                      <Text size="xs" c="dimmed">
                        VPP reserves {formatBytes(memory)} of its main memory for these inside addresses.
                      </Text>
                    )}
                    {memory > 0 && !memoryError && memory + others > heap * 0.75 && (
                      <Alert color="yellow" py="xs" title="Little main memory is left">
                        All rules together need {formatBytes(memory + others)} of {formatBytes(heap)}. If it runs out, VPP
                        stops, and all its cards with it. Use smaller prefixes, or first give VPP more main memory on the
                        page Overview.
                      </Alert>
                    )}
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
