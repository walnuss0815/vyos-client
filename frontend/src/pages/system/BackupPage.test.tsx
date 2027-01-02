import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it, vi } from 'vitest'
import PendingChangesBar from '../../components/PendingChangesBar'
import { downloadTextFile } from '../../lib/downloadFile'
import { useConfirmWindowStore } from '../../store/confirmWindow'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { useUnsavedCommitStore } from '../../store/unsavedCommit'
import { server } from '../../test/mocks/server'
import { enterPassword, renderWithProviders } from '../../test/testUtils'
import BackupPage from './BackupPage'

vi.mock('../../lib/downloadFile')

// The version of the router in test/mocks/handlers.ts.
const backup = (version = '1.5-rolling') =>
  `system {\n}\n\n// Warning: Do not remove the following line.\n// vyos-config-version: "system@33"\n// Release version: ${version}\n`

const button = (name: string) => screen.getByRole('button', { name })
const acknowledge = () => screen.getByRole('checkbox', { name: /I understand that this replaces everything/ })

async function choose(content: string) {
  await userEvent.upload(screen.getByLabelText('Configuration file'), new File([content], 'r1.boot'))
}

/** Answers a restore and returns what was sent. */
function answerRestore(status: number, answer: object) {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/config/import', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(answer, { status })
    }),
  )
  return bodies
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.mocked(downloadTextFile).mockClear()
  usePendingChangesStore.setState({ changes: [] })
  useUnsavedCommitStore.setState({ committedChanges: [] })
  useConfirmWindowStore.setState({ window: null })
})

it('downloads a backup with the password of the login and forgets it', async () => {
  let body: unknown
  server.use(
    http.post('/api/config/backup', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json({ fileName: 'r1-2026-12-28.boot', content: 'secret text' })
    }),
  )
  renderWithProviders(<BackupPage />)
  expect(screen.getByText('The file contains all passwords and keys in plain text')).toBeInTheDocument()
  await userEvent.click(button('Download backup'))
  await enterPassword()
  expect(await screen.findByText('Downloaded r1-2026-12-28.boot.')).toBeInTheDocument()
  expect(body).toEqual({ password: 'pw' })
  expect(downloadTextFile).toHaveBeenCalledExactlyOnceWith('r1-2026-12-28.boot', 'secret text')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(document.body).not.toHaveTextContent('secret text')
})

it('downloads nothing after a wrong password', async () => {
  server.use(http.post('/api/config/backup', () => HttpResponse.json({ error: 'Wrong password.' }, { status: 403 })))
  renderWithProviders(<BackupPage />)
  await userEvent.click(button('Download backup'))
  await enterPassword()
  expect(await screen.findByText('Wrong password.')).toBeInTheDocument()
  expect(downloadTextFile).not.toHaveBeenCalled()
})

it('restores a backup with Safe apply and leaves the confirmation to the commit bar', async () => {
  const bodies = answerRestore(200, { pendingConfirm: true, confirmSeconds: 120 })
  server.use(http.post('/api/config/commit/confirm', () => new HttpResponse(null, { status: 204 })))
  usePendingChangesStore.setState({
    changes: [{ id: 'a', op: { op: 'set', path: ['system', 'host-name'], value: 'x' }, label: '' }],
  })
  renderWithProviders(
    <>
      <BackupPage />
      <PendingChangesBar />
    </>,
  )
  expect(button('Restore backup')).toBeDisabled()
  await choose(backup())
  expect(await screen.findByText(/you lose access to this app/)).toBeInTheDocument()
  expect(screen.getByText(/1 queued change was made against the current configuration/)).toBeInTheDocument()
  expect(screen.queryByText(/another version/)).not.toBeInTheDocument()
  expect(screen.getAllByRole('checkbox', { name: 'Safe apply' })[0]).toBeChecked()
  expect(button('Restore backup')).toBeDisabled()
  await userEvent.click(acknowledge())
  await userEvent.click(button('Restore backup'))

  expect(await screen.findByText('Keep the restored configuration?')).toBeInTheDocument()
  expect(bodies).toEqual([{ content: backup(), mode: 'load', confirmSeconds: 90 }])
  expect(screen.getByLabelText('Configuration file')).toHaveValue('')
  // The newest revision isn't the running configuration until then.
  expect(button('Download backup')).toBeDisabled()
  await userEvent.click(button('Keep changes'))
  await waitFor(() => expect(button('Download backup')).toBeEnabled())
  expect(useUnsavedCommitStore.getState().committedChanges[0].summary?.text).toBe('Restored the backup r1.boot')
  expect(usePendingChangesStore.getState().changes).toHaveLength(1)
})

it('restores without Safe apply, and asks again for another file', async () => {
  const bodies = answerRestore(200, { pendingConfirm: false })
  renderWithProviders(<BackupPage />)
  await choose(backup())
  await userEvent.click(await screen.findByRole('checkbox', { name: /I understand/ }))
  await choose(backup())
  await waitFor(() => expect(acknowledge()).not.toBeChecked())
  await userEvent.click(acknowledge())
  await userEvent.click(screen.getByRole('checkbox', { name: 'Safe apply' }))
  await userEvent.click(button('Restore backup'))
  expect(await screen.findByText('Backup restored.')).toBeInTheDocument()
  expect(bodies).toEqual([{ content: backup(), mode: 'load' }])
  expect(useUnsavedCommitStore.getState().committedChanges).toHaveLength(1)
})

it('refuses other files and warns about another version', async () => {
  renderWithProviders(<BackupPage />)
  await choose("set system host-name 'r1'")
  expect(await screen.findByText(/contains commands and isn't a backup/)).toBeInTheDocument()
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  expect(button('Restore backup')).toBeDisabled()
  await choose(backup('2025.11'))
  expect(await screen.findByText(/It is from 2025.11, and the router runs 1.5-rolling/)).toBeInTheDocument()
})

const CUTS_OFF = /Restoring it cuts this app off/
const OTHER_KEY = /with another API key than this app uses, it stays cut off too/
const withService = (inside: string) => backup().replace('system {', `service {\n${inside}}\nsystem {`)

it.each([
  ['no service https', backup(), CUTS_OFF, OTHER_KEY],
  ['service https without the API', withService('    https {\n    }\n'), CUTS_OFF, OTHER_KEY],
  ['service https api', withService('    https {\n        api {\n        }\n    }\n'), OTHER_KEY, CUTS_OFF],
])('warns that a restore can cut this app off, with %s in the file', async (_name, content, shown, hidden) => {
  renderWithProviders(<BackupPage />)
  await choose(content)
  expect(await screen.findByText(shown)).toBeInTheDocument()
  expect(screen.queryByText(hidden)).not.toBeInTheDocument()
})

it('says that parts can be applied if VyOS rejects the backup in the commit', async () => {
  renderWithProviders(<BackupPage />)
  await choose(backup())
  await userEvent.click(await screen.findByRole('checkbox', { name: /I understand/ }))
  answerRestore(422, { error: '[[service snmp]] failed\nCommit failed' })
  await userEvent.click(button('Restore backup'))
  expect(await screen.findByText(/service snmp.* failed/)).toBeInTheDocument()
  expect(screen.getByText('VyOS can have applied parts of the file, and keeps them.')).toBeInTheDocument()

  answerRestore(422, { error: 'Syntax error on line 3' })
  await userEvent.click(button('Restore backup'))
  expect(await screen.findByText('Syntax error on line 3')).toBeInTheDocument()
  expect(screen.queryByText(/can have applied parts/)).not.toBeInTheDocument()
})
