import { Alert, Anchor, Badge, Button, Stack } from '@mantine/core'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Column } from '../../components/DataTable'
import EmptyState from '../../components/EmptyState'
import FilteredTable from '../../components/FilteredTable'
import LoadState from '../../components/LoadState'
import Section from '../../components/Section'
import { RestoreRevisionDialog, RevisionChangesDialog } from '../../components/system/RevisionDialogs'
import { isNotConfigured } from '../../hooks/useLiveState'
import { useCommitConfirm } from '../../hooks/useSafeApply'
import { getRevisions, type ListedRevision, type Revision } from '../../lib/vyosApi'

const WAYS: Record<string, string> = { 'vyos-http-api': 'API', cli: 'command line', init: 'at startup' }
const howOf = ({ via }: Revision) => WAYS[via] ?? via

const columns: Column<Revision>[] = [
  { label: 'When', render: (revision) => revision.time },
  { label: 'Who', render: (revision) => revision.user },
  { label: 'How', render: howOf },
]

/** The configurations that VyOS keeps, one for each commit. */
export default function HistoryPage() {
  const { data, isError, error } = useQuery({
    queryKey: ['revisions'],
    queryFn: getRevisions,
    select: (res) => res.revisions,
  })
  const { blockedReason } = useCommitConfirm(true)
  const [open, setOpen] = useState<{ revision: ListedRevision; restore: boolean }>()
  const close = () => setOpen(undefined)

  if (isNotConfigured(error)) {
    return (
      <EmptyState>
        VyOS keeps no history. Enter how many versions to keep in the{' '}
        <Anchor component={Link} to="/system/commit-archive" inherit>
          commit archive
        </Anchor>
        .
      </EmptyState>
    )
  }

  return (
    <LoadState loaded={data !== undefined} isError={isError} error="Failed to load the history.">
      <Section
        title="Commits"
        help="Commits from this app are listed as root and API, because VyOS doesn't know who is logged in here. The times are from the router's clock."
      >
        <Stack gap="sm">
          {blockedReason && (
            <Alert color="yellow" py="xs">
              {blockedReason}
            </Alert>
          )}
          <FilteredTable
            rows={data ?? []}
            rowKey={(revision) => String(revision.number)}
            columns={columns}
            filterBy={(revision) => [revision.time, revision.user, howOf(revision)]}
            filterPlaceholder="Part of a date, user or way"
            // VyOS doesn't list a commit until it is confirmed.
            badges={(revision) => revision.number === 0 && !blockedReason && <Badge color="green">Current</Badge>}
            actions={(revision) => {
              const listed = { number: revision.number, time: revision.time, newest: data?.[0].time ?? '' }
              const isOldest = revision.number + 1 === data?.length
              return (
                <>
                  {!isOldest && (
                    <Button
                      variant="subtle"
                      size="compact-sm"
                      aria-label={`Show changes of ${revision.time}`}
                      onClick={() => setOpen({ revision: listed, restore: false })}
                    >
                      Show changes
                    </Button>
                  )}
                  {revision.number > 0 && (
                    <Button
                      variant="subtle"
                      size="compact-sm"
                      aria-label={`Restore ${revision.time}`}
                      disabled={blockedReason !== null}
                      onClick={() => setOpen({ revision: listed, restore: true })}
                    >
                      Restore
                    </Button>
                  )}
                </>
              )
            }}
            empty="No commits yet."
          />
        </Stack>
      </Section>
      {open &&
        (open.restore ? (
          <RestoreRevisionDialog revision={open.revision} onClose={close} />
        ) : (
          <RevisionChangesDialog revision={open.revision} onClose={close} />
        ))}
    </LoadState>
  )
}
