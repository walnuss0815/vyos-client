import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ComponentType } from 'react'
import { expect } from 'vitest'
import ImportPage from '../pages/configtree/ImportPage'
import BackupPage from '../pages/system/BackupPage'
import HistoryPage from '../pages/system/HistoryPage'
import PowerPage from '../pages/system/PowerPage'
import { usePendingChangesStore } from '../store/pendingChanges'
import { useUnsavedCommitStore } from '../store/unsavedCommit'

export const CHANGE = { id: 'a', op: { op: 'set' as const, path: ['system', 'host-name'], value: 'r1' }, label: '' }

export const click = async (name: string) => userEvent.click(await screen.findByRole('button', { name }))
const choose = async (content: string) =>
  userEvent.upload(await screen.findByLabelText('Configuration file'), new File([content], 'r1.boot'))

export const revisionHandlers = [
  http.get('/api/config/revisions', () =>
    HttpResponse.json({
      revisions: [
        { number: 0, time: '2026-12-28 13:20:00', user: 'root', via: 'cli' },
        { number: 1, time: '2026-12-28 11:05:00', user: 'root', via: 'cli' },
      ],
    }),
  ),
  http.get('/api/config/revisions/:number/diff', () =>
    HttpResponse.json({ lines: [{ added: true, words: ['system', 'host-name', 'old'] }] }),
  ),
]

/** Every way to change the configuration at once: a name, the page besides the
 * commit bar, and what the user does. */
export const changeFlows: [string, ComponentType | null, () => Promise<void>][] = [
  [
    'a commit',
    null,
    async () => {
      usePendingChangesStore.setState({ changes: [CHANGE] })
      await click('Commit')
    },
  ],
  [
    'a rollback from the commit bar',
    null,
    async () => {
      useUnsavedCommitStore.setState({ committedChanges: [CHANGE] })
      await click('Roll back')
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))
    },
  ],
  [
    'a rollback',
    PowerPage,
    async () => {
      await click('Roll back')
      await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Roll back' }))
    },
  ],
  [
    'an import',
    ImportPage,
    async () => {
      await choose('system {\n}\n')
      await waitFor(() => expect(screen.getByRole('button', { name: 'Import configuration' })).toBeEnabled())
      await click('Import configuration')
      await click('Import now')
    },
  ],
  [
    'the restore of a revision',
    HistoryPage,
    async () => {
      await click('Restore 2026-12-28 11:05:00')
      await waitFor(() => expect(screen.getByRole('button', { name: 'Restore' })).toBeEnabled())
      await click('Restore')
    },
  ],
  [
    'the restore of a backup',
    BackupPage,
    async () => {
      await choose('system {\n}\n\n// vyos-config-version: "system@30"\n// Release version: 1.5-rolling\n')
      await userEvent.click(await screen.findByRole('checkbox', { name: /I understand/ }))
      await click('Restore backup')
    },
  ],
]

