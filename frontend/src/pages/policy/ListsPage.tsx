import type { Column } from '../../components/DataTable'
import LoadState from '../../components/LoadState'
import AccessListRuleForm from '../../components/policy/AccessListRuleForm'
import PolicyListRuleForm from '../../components/policy/PolicyListRuleForm'
import PolicySection from '../../components/policy/PolicySection'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import {
  accessListNumberError,
  describeEnd,
  describeLengths,
  isExtendedList,
  matchedLengths,
  parseAccessListRule,
  type AccessListRuleValues,
} from '../../lib/accessListForm'
import { parsePolicyListRule, type PolicyListRuleValues } from '../../lib/policyListForm'
import type { PolicyRule } from '../../lib/policyParse'

const columns: Column<PolicyListRuleValues>[] = [{ label: 'Expression', render: (rule) => rule.regex, mono: true }]

const noSpaces = (name: string) => (/\s/.test(name) ? 'Leave out the spaces.' : undefined)
const simpleName = (name: string) =>
  /^[-_a-zA-Z0-9]+$/.test(name) ? undefined : 'Use only letters, digits, - and _.'

const LISTS = [
  {
    node: 'as-path-list',
    kind: 'AS path list',
    title: 'AS paths',
    help: 'Matches BGP routes by the networks (autonomous systems) they went through.',
    checkName: noSpaces,
  },
  {
    node: 'community-list',
    kind: 'community list',
    title: 'Communities',
    help: 'Matches BGP routes by the marks that routers put on them, such as 64512:100.',
    checkName: noSpaces,
  },
  {
    node: 'extcommunity-list',
    kind: 'extended community list',
    title: 'Extended communities',
    help: 'Matches BGP routes by marks with a type, such as the route targets of VPNs.',
    checkName: simpleName,
  },
  {
    node: 'large-community-list',
    kind: 'large community list',
    title: 'Large communities',
    help: 'Matches BGP routes by marks with three numbers, such as 64512:1:1.',
    checkName: simpleName,
  },
] as const

const ACCESS_LIST_HELP =
  'Matches routes by their network, not traffic: that is what the firewall is for. Prefix lists are the better choice, and can do the same. VyOS only needs access lists for OSPF (routes from other protocols, import and export lists of an area), distances in RIP, and MPLS.'

const accessListColumns: Column<AccessListRuleValues & PolicyRule>[] = [
  { label: 'Network', render: ({ source }) => describeEnd(source), mono: true },
  { label: 'Lengths', render: describeRouteLengths, mono: true },
]

function describeRouteLengths({ list, source, destination }: AccessListRuleValues & PolicyRule) {
  if (source.network.includes(':')) return source.exact ? 'exact' : `${source.network.split('/')[1]} to 128`
  if (!isExtendedList(list) || destination.kind === 'any') return 'any'
  return describeLengths(matchedLengths(destination)) ?? `none (${describeEnd(destination)} is no netmask)`
}

function describeNumber(number: string) {
  return isExtendedList(number)
    ? 'Extended list: compares the network and the length of a route.'
    : 'Standard list: only compares the network of a route.'
}

export default function ListsPage() {
  const { loaded, isError } = useQueuedConfig('policy')

  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load policy configuration.">
      {LISTS.map((list) => (
        <PolicySection
          key={list.node}
          {...list}
          columns={columns}
          parseRule={parsePolicyListRule}
          RuleForm={PolicyListRuleForm}
        />
      ))}
      <PolicySection
        node="access-list"
        kind="IPv4 access list"
        title="IPv4 access lists"
        help={ACCESS_LIST_HELP}
        columns={accessListColumns}
        parseRule={parseAccessListRule}
        checkName={accessListNumberError}
        describeNumber={describeNumber}
        RuleForm={AccessListRuleForm}
      />
      <PolicySection
        node="access-list6"
        kind="IPv6 access list"
        title="IPv6 access lists"
        help={ACCESS_LIST_HELP}
        columns={accessListColumns}
        parseRule={parseAccessListRule}
        checkName={noSpaces}
        RuleForm={AccessListRuleForm}
      />
    </LoadState>
  )
}
