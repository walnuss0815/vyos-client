import { Button, Group, Paper, Text } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { AreaAction } from '../../components/AreaLayout'
import AddNodeDrawer from '../../components/configtree/AddNodeDrawer'
import { ConfigNodes } from '../../components/configtree/ConfigNode'
import { TreeLocked } from '../../components/configtree/treeLocked'
import LoadState from '../../components/LoadState'
import { useLockReason } from '../../hooks/useLockReason'
import { treePath } from '../../lib/configTreeLink'
import { downloadTextFile, exportTimestamp } from '../../lib/downloadFile'
import { applyChanges } from '../../lib/queuedRows'
import { getConfigTree } from '../../lib/vyosApi'
import { usePendingChangesStore } from '../../store/pendingChanges'

const ROOT: string[] = []
const QUERY_KEY = ['config-tree']

/** The whole configuration, with the queued changes. */
export default function TreePage() {
  const { data, isError } = useQuery({ queryKey: QUERY_KEY, queryFn: () => getConfigTree() })
  const lockReason = useLockReason(QUERY_KEY)
  const changes = usePendingChangesStore((s) => s.changes)
  const before = data?.data
  const after = useMemo(() => applyChanges(before, changes), [before, changes])
  const [adding, setAdding] = useState(false)

  // Kept when the hash changes to something else, such as #content.
  const { hash, key } = useLocation()
  const [target, setTarget] = useState<{ path: string[]; key: string }>()
  const linked = treePath(hash)
  if (linked && target?.key !== key) setTarget({ path: linked, key })

  return (
    <>
      <AreaAction>
        <Group gap="xs" wrap="nowrap">
          <Button
            variant="default"
            disabled={!data}
            onClick={() =>
              downloadTextFile(
                `vyos-config-${exportTimestamp()}.json`,
                JSON.stringify(before, null, 2),
                'application/json',
              )
            }
          >
            Download
          </Button>
          <Button disabled={!data || !!lockReason} onClick={() => setAdding(true)}>
            Add node
          </Button>
        </Group>
      </AreaAction>

      <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the configuration.">
        {lockReason && (
          <Text size="sm" c="dimmed" mb="xs">
            {lockReason}
          </Text>
        )}
        <Paper withBorder p="xs">
          <TreeLocked value={lockReason !== undefined}>
            <ConfigNodes key={target?.key} path={ROOT} before={before} after={after} target={target?.path} />
          </TreeLocked>
        </Paper>
      </LoadState>

      {adding && <AddNodeDrawer path={ROOT} node={after} onClose={() => setAdding(false)} />}
    </>
  )
}
