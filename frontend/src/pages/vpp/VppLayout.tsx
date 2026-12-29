import { Alert, Button } from '@mantine/core'
import { Outlet } from 'react-router-dom'
import AreaLayout from '../../components/AreaLayout'
import CommitProblems from '../../components/CommitProblems'
import LoadState from '../../components/LoadState'
import { useSystemInfo } from '../../hooks/useSystemInfo'
import { useVpp } from '../../hooks/useVpp'
import { hasOldVpp, VPP, vppExporterPath } from '../../lib/vppForm'
import type { ConfigOp } from '../../lib/vyosApi'
import { queueChanges } from '../../store/pendingChanges'
import { AREA_TABS } from '../areaTabs'

/** Not in the menu, because only few routers use VPP. */
export default function VppLayout() {
  return <AreaLayout title={VPP} tabs={AREA_TABS.vpp} back={{ to: '/system/more', label: 'System › More' }} />
}

/** The pages of VPP, if the router has the VPP that they are made for. */
export function VppPages() {
  const { data: systemInfo, isPending } = useSystemInfo()
  const { loaded, isError, problems, left } = useVpp()
  const version = systemInfo?.version

  if (hasOldVpp(version)) {
    return (
      <Alert color="blue">
        This router runs VyOS {version}, which only has an early version of VPP with other settings. These pages need
        VyOS 2026.03 or newer. What is configured already is in the Config Tree under vpp.
      </Alert>
    )
  }

  const leftOps: ConfigOp[] = [
    ...(left.interfaces ? [{ op: 'delete', path: ['interfaces', 'vpp'] } satisfies ConfigOp] : []),
    ...(left.exporter ? [{ op: 'delete', path: vppExporterPath() } satisfies ConfigOp] : []),
  ]
  return (
    <LoadState loaded={loaded && !isPending} isError={isError} error="Failed to load the configuration of VPP.">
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
