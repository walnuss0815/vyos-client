import { Alert, Badge } from '@mantine/core'
import { useMemo } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import CommitProblems from '../../components/CommitProblems'
import EntryPage from '../../components/EntryPage'
import RuleList from '../../components/firewall/RuleList'
import RulesetFields from '../../components/firewall/RulesetFields'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import SettingsForm from '../../components/SettingsForm'
import { useAppConnection } from '../../hooks/useAppConnection'
import { parseRulesetRows, useFirewallConfig } from '../../hooks/useFirewallConfig'
import { canAffectAccess } from '../../lib/appConnection'
import { missingGroupProblems } from '../../lib/firewallGroupUses'
import { RULESET_KINDS, rulesetPath, rulesetTitle, type RulesetRef } from '../../lib/firewallParse'
import {
  conntrackProblems,
  guardsRouter,
  rulesetDeleteWarning,
  rulesetSettings,
  rulesetToOps,
  rulesetUsers,
  targetProblems,
  untrackedStates,
} from '../../lib/firewallRulesetForm'
import { FAMILY_LABELS, type FirewallRuleset } from '../../lib/firewallTypes'

const LOCKOUT = {
  edit: 'This rule can decide whether you reach the router, including this app. Use Safe apply for the commit.',
  delete:
    'You can lose access to the router, including this app, if this rule lets you in. Use Safe apply for the commit.',
  renumber: 'These rules can decide whether you reach the router, including this app. Use Safe apply for the commit.',
}

/** What the ruleset has to do with the user's access to the router. */
function describeAccess({ kind, id, family }: RulesetRef) {
  if (family === 'bridge') {
    return 'If you reach the router through a bridge, this ruleset also decides about that, whatever the input ruleset accepts.'
  }
  if (kind === 'custom') return 'Traffic of the router itself passes this ruleset, maybe also that of this app.'
  if (id === 'prerouting') {
    return 'This ruleset sees everything that reaches the router, also what is for this app, before the input ruleset does. notrack can lock you out too, if the input ruleset only accepts known connections.'
  }
  if (id === 'input') return 'This ruleset decides who reaches the router itself, including this app.'
  return 'This ruleset decides what the router itself may send, including the answers of this app.'
}

const FAMILIES = ['ipv4', 'ipv6', 'bridge'] as const
const KINDS = ['base', 'raw', 'custom'] as const

export default function RulesetDetailPage() {
  const params = useParams()
  const { id = '' } = params
  const family = FAMILIES.find((family) => family === params.family)
  const kind = KINDS.find((kind) => kind === params.kind)
  if (!family || !kind) {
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
  const { app, loading } = useAppConnection()
  // With thousands of rules, this is too slow for each render.
  const { users, guards, untracked, problems } = useMemo(() => {
    const ref = { family, kind, id }
    return {
      users: kind === 'custom' ? rulesetUsers(after, ref) : [],
      guards: guardsRouter(after, ref),
      untracked: untrackedStates(after, ref),
      problems: [...conntrackProblems(after, ref), ...targetProblems(after, ref), ...missingGroupProblems(after, ref)],
    }
  }, [after, family, kind, id])
  // VyOS always has the base chains, so there is only something to restore.
  const hasOwnNode = kind === 'custom' || ruleset?.queued === 'deleted'

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load firewall configuration.">
      <EntryPage
        back={{ to: '/firewall/rulesets', label: 'Rulesets' }}
        kind={`${FAMILY_LABELS[family]} ${RULESET_KINDS[kind]}`}
        name={id}
        row={ruleset}
        path={hasOwnNode ? rulesetPath(rulesetRef) : undefined}
        warning={ruleset && rulesetDeleteWarning(ruleset, users)}
        warnNew={users.length > 0}
        badges={
          <>
            <Badge>{FAMILY_LABELS[family]}</Badge>
            {kind === 'raw' && <Badge color="gray">Raw</Badge>}
          </>
        }
      >
        {(row) => (
          <>
            <CommitProblems problems={problems} />
            {guards && (
              <Alert color="yellow" mb="md" py="xs">
                {describeAccess(rulesetRef)} If you drop by default, or delete, disable, change or move a rule, you can
                lose access. Use Safe apply for the commit.
              </Alert>
            )}
            {untracked.length > 0 && (
              <Alert color="yellow" mb="md" py="xs">
                Rules here lead to {untracked.join(', ')}, where rules match a connection state. It is not known yet at
                this point: invalid matches all traffic, and the other states none.
              </Alert>
            )}
            <RuleList rulesetRef={rulesetRef} deleted={row.queued === 'deleted'} lockout={guards ? { ...LOCKOUT, canMatch: (rule) => canAffectAccess(rule, rulesetRef, app) } : undefined} loading={guards && loading} />
            <Section title="Settings">
              <SettingsForm
                target={rulesetTitle(rulesetRef)}
                saved={rulesetSettings(row)}
                committed={rulesetSettings(committed.ruleset)}
                toOps={(before, after) => rulesetToOps(rulesetRef, before, after)}
              >
                {(form) => (
                  <RulesetFields
                    rulesetRef={rulesetRef}
                    guardsRouter={guards}
                    committed={committed.ruleset && rulesetSettings(committed.ruleset)}
                    {...form}
                  />
                )}
              </SettingsForm>
            </Section>
          </>
        )}
      </EntryPage>
    </LoadState>
  )
}
