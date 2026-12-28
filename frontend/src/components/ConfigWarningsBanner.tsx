import { Anchor } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useConfigWarnings } from '../hooks/useConfigWarnings'
import { useSystemInfo } from '../hooks/useSystemInfo'
import Banner, { BannerItem } from './Banner'

/**
 * Persistent, global "possible security misconfiguration" banner -
 * see lib/configWarnings.ts for the individual checks and
 * hooks/useConfigWarnings.ts for how they're sourced. Rendered above
 * Layout.tsx's <main> on every authenticated page, so that it stays in
 * view while the page scrolls - not a dedicated audit page, and not
 * inline per-page warnings (both considered and explicitly not chosen
 * for this pass).
 *
 * Unlike PendingChangesBar, this has no dismiss/acknowledge action -
 * these are standing facts about the committed configuration, not a
 * one-time notification, so it stays visible for as long as the
 * underlying condition does. Collapsed to a single summary line by
 * default (same collapse/expand interaction PendingChangesBar uses),
 * expandable to see every individual warning's message.
 *
 * Disabled by default (CONFIG_WARNINGS_ENABLED, surfaced via
 * useSystemInfo()'s configWarningsEnabled field) - the checks
 * themselves are opinionated security-posture judgment calls, not
 * factual VyOS state, so this is opt-in rather than always-on. This
 * outer component only calls useSystemInfo() (already fetched/cached
 * everywhere in this app, so checking the flag here costs nothing
 * extra) and mounts ConfigWarningsBannerContent - where
 * useConfigWarnings() and its three underlying config-tree fetches
 * actually happen - only when the flag is on, so a disabled banner
 * has zero fetch overhead of its own, not just a hidden UI.
 */
export default function ConfigWarningsBanner() {
  const { data: systemInfo } = useSystemInfo()
  if (!systemInfo?.configWarningsEnabled) return null
  return <ConfigWarningsBannerContent />
}

function ConfigWarningsBannerContent() {
  const { warnings, isLoading } = useConfigWarnings()
  const [expanded, setExpanded] = useState(false)

  if (isLoading || warnings.length === 0) return null

  return (
    <Banner
      color="yellow"
      title={`${warnings.length} configuration warning${warnings.length === 1 ? '' : 's'}`}
      expanded={expanded}
      onToggle={() => setExpanded((v) => !v)}
    >
      {warnings.map((w) => (
        <BannerItem key={w.id} severity="yellow">
          <Anchor component={Link} to={w.to} inherit onClick={() => setExpanded(false)}>
            {w.message}
          </Anchor>
        </BannerItem>
      ))}
    </Banner>
  )
}
