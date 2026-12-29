import { Alert, Badge } from '@mantine/core'
import { Navigate, useParams } from 'react-router-dom'
import CommitProblems from '../../components/CommitProblems'
import EntryPage from '../../components/EntryPage'
import RuleList from '../../components/firewall/RuleList'
import RulesetFields from '../../components/firewall/RulesetFields'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import { parseRulesetRows, useFirewallConfig } from '../../hooks/useFirewallConfig'
import { missingGroupProblems } from '../../lib/firewallGroupUses'
import { rulesetPath, type RulesetRef } from '../../lib/firewallParse'
import {
  conntrackProblems,
  guardsRouter,
  rulesetDeleteWarning,
  rulesetSettings,
  rulesetToOps,
  rulesetUsers,
} from '../../lib/firewallRulesetForm'
import { FAMILY_LABELS, type FirewallRuleset } from '../../lib/firewallTypes'

const LOCKOUT = {
  edit: 'This rule can decide whether you reach the router, including this app. Use Safe apply for the commit.',
  delete:
    'You can lose access to the router, including this app, if this rule lets you in. Use Safe apply for the commit.',
}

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
  const guards = guardsRouter(after, rulesetRef)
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
            <CommitProblems
              problems={[...conntrackProblems(after, rulesetRef), ...missingGroupProblems(after, rulesetRef)]}
            />
            {guards && (
              <Alert color="yellow" mb="md" py="xs">
                {kind === 'custom'
                  ? 'Traffic of the router itself passes this ruleset, maybe also that of this app.'
                  : id === 'input'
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
                {(form) => <RulesetFields rulesetRef={rulesetRef} guardsRouter={guards} {...form} />}
              </SettingsForm>
            </Section>
            <RuleList rulesetRef={rulesetRef} deleted={row.queued === 'deleted'} lockout={guards ? LOCKOUT : undefined} />
          </>
        )}
      </EntryPage>
    </LoadState>
  )
}
