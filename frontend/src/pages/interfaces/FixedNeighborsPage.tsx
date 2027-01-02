import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import FixedArpEntries, { FixedArpForm, type ArpForm } from '../../components/interfaces/FixedArpEntries'
import NeighborProxies from '../../components/interfaces/NeighborProxies'
import LoadError from '../../components/LoadError'
import LoadState from '../../components/LoadState'
import { useAccessAddresses } from '../../hooks/useAccessAddresses'
import { useNeighbors } from '../../hooks/useNeighbors'
import { useQueuedConfig } from '../../hooks/useQueuedConfig'
import { fixedArpPath, neighborProxyPath, parseFixedArp, parseNeighborProxies, type FixedArpEntry } from '../../lib/fixedArpForm'
import { ipv6ToInt } from '../../lib/ipv6'
import { neighborState } from '../../lib/neighborState'
import type { Queued } from '../../lib/queuedRows'

/** What the router is told about its neighbors: fixed ARP entries, and the
 * addresses that it answers for. The devices themselves are on the page before. */
export default function FixedNeighborsPage() {
  const ipv4 = useNeighbors('ipv4')
  const ipv6 = useNeighbors('ipv6')
  const config = useQueuedConfig('protocols')
  const access = useAccessAddresses()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<ArpForm>()

  const fixed = config.rows<FixedArpEntry>(parseFixedArp, fixedArpPath)
  const proxies = config.rows(parseNeighborProxies, ({ address }) => neighborProxyPath(address))

  // After a commit, the last answer is from before it.
  const isOutdated = ipv4.isFetching && queryClient.getQueryState(['neighbors', 'ipv4'])?.isInvalidated
  const isMissing = (entry: Queued<FixedArpEntry>) =>
    !entry.queued &&
    !ipv4.isError &&
    !isOutdated &&
    ipv4.data !== undefined &&
    !ipv4.data.neighbors.some(
      (neighbor) =>
        neighbor.address === entry.address &&
        neighbor.interface === entry.interface &&
        neighborState(neighbor.state) === 'fixed',
    )

  const isNeighbor = (address: string, iface: string) =>
    [...(ipv4.data?.neighbors ?? []), ...(ipv6.data?.neighbors ?? [])].some(
      (neighbor) =>
        neighbor.interface === iface &&
        neighbor.macAddress !== '' &&
        (ipv6ToInt(neighbor.address) ?? neighbor.address) === (ipv6ToInt(address) ?? address),
    )

  return (
    <LoadState loaded={config.loaded} isError={config.isError} error="Failed to load the fixed ARP entries.">
      {ipv4.isError && <LoadError>Failed to load the IPv4 neighbors, so it is not known which entries are in use.</LoadError>}
      {ipv6.isError && <LoadError>Failed to load the IPv6 neighbors, so the form can't warn about addresses that devices use.</LoadError>}
      <FixedArpEntries entries={fixed} isMissing={isMissing} onOpen={setForm} />
      <NeighborProxies proxies={proxies} isNeighbor={isNeighbor} />
      {form && <FixedArpForm {...form} entries={fixed} access={access} onClose={() => setForm(undefined)} />}
    </LoadState>
  )
}
