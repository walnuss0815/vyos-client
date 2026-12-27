import { Alert, Badge, SimpleGrid } from '@mantine/core'
import { Navigate, useParams } from 'react-router-dom'
import EntryPage from '../../components/EntryPage'
import DefaultActionField from '../../components/firewall/DefaultActionField'
import RuleList from '../../components/firewall/RuleList'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import TextField from '../../components/TextField'
import { parseRulesetRows, useFirewallConfig } from '../../hooks/useFirewallConfig'
import { descriptionError } from '../../lib/fieldChecks'
import { rulesetPath, type RulesetRef } from '../../lib/firewallParse'
import {
  guardsRouter,
  rulesetDeleteWarning,
  rulesetSettings,
  rulesetToOps,
  rulesetUsers,
} from '../../lib/firewallRulesetForm'
import { FAMILY_LABELS, type FirewallRuleset } from '../../lib/firewallTypes'

export default function RulesetDetailPage() {
  const { family, kind, id = '' } = useParams()
  if ((family !== 'ipv4' && family !== 'ipv6') || (kind !== 'base' && kind !== 'custom')) {
    return <Navigate to="/firewall/rulesets" replace />
  }
  // Another ruleset is another page: nothing typed must carry over.
  return <RulesetPage key={`${family} ${kind} ${id}`} rulesetRef={{ family, kind, id }} />
}

function RulesetPage({ rulesetRef }: { rulesetRef: RulesetRef }) {
  const { family, kind, id } = rulesetRef
  const { rulesets, after, node, loaded, isError } = useFirewallConfig()

  const isThis = (ruleset: FirewallRuleset) =>
    ruleset.kind === kind && ruleset.family === family && ruleset.id === id
  const ruleset = rulesets.find(isThis)
  const { committed } = node((firewall) => ({ ruleset: parseRulesetRows(firewall).find(isThis) }), rulesetPath(rulesetRef))
  const users = kind === 'custom' ? rulesetUsers(after, rulesetRef) : []
  // VyOS always has the base chains, so there is only something to restore.
  const hasOwnNode = kind === 'custom' || ruleset?.queued === 'deleted'

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
      <EntryPage
        back={{ to: '/firewall/rulesets', label: 'Rulesets' }}
        kind={`${FAMILY_LABELS[family]} ruleset`}
        name={id}
        row={ruleset}
        path={hasOwnNode ? rulesetPath(rulesetRef) : undefined}
        warning={ruleset && rulesetDeleteWarning(ruleset, users)}
        warnNew={users.length > 0}
        badges={<Badge>{FAMILY_LABELS[family]}</Badge>}
      >
        {(row) => (
          <>
            {guardsRouter(rulesetRef) && (
              <Alert color="yellow" mb="md" py="xs">
                {id === 'input'
                  ? 'This ruleset decides who reaches the router itself, including this app.'
                  : 'This ruleset decides what the router itself may send, including the answers of this app.'}{' '}
                If you drop by default, or delete, disable, change or move a rule, you can lose access. Use Safe apply for
                the commit.
              </Alert>
            )}
            <Section title="Settings">
              <SettingsForm
                target={`${FAMILY_LABELS[family]} ruleset ${id}`}
                saved={rulesetSettings(row)}
                committed={rulesetSettings(committed.ruleset)}
                toOps={(before, after) => rulesetToOps(rulesetRef, before, after)}
              >
                {({ values, update }) => (
                  <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
                    <DefaultActionField
                      kind={kind}
                      value={values.defaultAction}
                      onChange={(value) => update('defaultAction', value)}
                    />
                    <TextField
                      label="Description"
                      value={values.description}
                      onChange={(value) => update('description', value)}
                      error={descriptionError(values.description)}
                    />
                  </SimpleGrid>
                )}
              </SettingsForm>
            </Section>
            <RuleList rulesetRef={rulesetRef} deleted={row.queued === 'deleted'} />
          </>
        )}
      </EntryPage>
    </LoadState>
  )
}
