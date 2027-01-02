import { Button } from '@mantine/core'
import { Outlet } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'
import CommitProblems from '../../components/CommitProblems'
import LoadState from '../../components/LoadState'
import { useVpp } from '../../hooks/useVpp'
import { VPP, vppExporterPath } from '../../lib/vppForm'
import type { ConfigOp } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'
import { AREA_TABS } from '../areaTabs'

/** Not in the menu, because only few routers use VPP. */
export default function VppLayout() {
  return (
    <AreaLayout
      title={VPP}
      help="VPP forwards packets much faster than Linux and takes over whole network cards. It needs a supported card, 8 GB of memory and 4 processor cores."
      tabs={AREA_TABS.vpp}
      back={{ to: '/system', label: 'System' }}
    />
  )
}

/** What all pages of VPP show above their own content. */
export function VppPages() {
  const { loaded, isError, problems, left } = useVpp()

  const leftOps: ConfigOp[] = [
    ...(left.interfaces ? [{ op: 'delete', path: ['interfaces', 'vpp'] } satisfies ConfigOp] : []),
    ...(left.exporter ? [{ op: 'delete', path: vppExporterPath() } satisfies ConfigOp] : []),
  ]
  return (
    <LoadState loaded={loaded} isError={isError} error="Failed to load the configuration of VPP.">
      <CommitProblems problems={problems}>
        {leftOps.length > 0 && (
          <Button
            variant="default"
            size="compact-xs"
            mt="xs"
            onClick={() => queueChanges(leftOps, { kind: 'deleted', text: 'what belongs to VPP' })}
          >
            Remove what belongs to VPP too
          </Button>
        )}
      </CommitProblems>
      <Outlet />
    </LoadState>
  )
}
