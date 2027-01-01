import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, expect, it, vi } from 'vitest'
import { downloadTextFile } from '../../lib/downloadFile'
import PendingChangesBar from '../PendingChangesBar'
import CertificatesPage from '../../pages/pki/CertificatesPage'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { enterPassword, renderWithProviders } from '../../test/testUtils'

vi.mock('../../lib/downloadFile')

const KEY = { private: { key: '••••••••' } }
const PKI = {
  certificate: {
    web: { certificate: 'MIIB', ...KEY },
    nokey: { certificate: 'MIIB' },
    acme: { acme: { 'domain-name': ['a.example.com'], email: 'admin@example.com' } },
    old: { certificate: 'MIIB', ...KEY },
  },
}
const pem = (kind: string) =>
  `-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n-----BEGIN ${kind}-----\nc2VjcmV0\n`

const change = (op: 'set' | 'delete', name: string, ...rest: string[]) => ({
  id: [name, ...rest].join(' '),
  op: { op, path: ['pki', 'certificate', name, ...rest], value: op === 'set' ? 'x' : undefined },
  label: '',
})

/** Answers the download and returns what was sent. */
function answerExport(answer: object, status = 200) {
  const bodies: unknown[] = []
  server.use(
    http.post('/api/pki/export', async ({ request }) => {
      bodies.push(await request.json())
      return HttpResponse.json(answer, { status })
    }),
  )
  return bodies
}

async function clickDownload(name: string) {
  await userEvent.click(await screen.findByRole('button', { name: `Download certificate ${name}` }))
}

beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(downloadTextFile).mockClear()
  usePendingChangesStore.setState({ changes: [] })
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: PKI })))
})

it('downloads a certificate with the password of the login and keeps nothing', async () => {
  const content = pem('PRIVATE KEY')
  const bodies = answerExport({ fileName: 'web.pem', content })
  const { queryClient } = renderWithProviders(<CertificatesPage />)
  await clickDownload('web')
  expect(screen.getByLabelText('Your login password')).toHaveAccessibleDescription(
    /the CAs above it that are on the router, and its private key. The app logs who has downloaded it/,
  )
  await enterPassword()
  expect(await screen.findByRole('status')).toHaveTextContent(/^Downloaded web.pem. .*private key in plain text/)
  expect(bodies).toEqual([{ name: 'web', password: 'pw' }])
  expect(downloadTextFile).toHaveBeenCalledExactlyOnceWith('web.pem', content)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Download certificate web' })).toHaveFocus())
  const stored = JSON.stringify([{ ...sessionStorage }, { ...localStorage }, queryClient.getQueryCache().getAll()])
  expect(stored + document.body.textContent).not.toContain('c2VjcmV0')

  // Each download asks again.
  await clickDownload('web')
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Your login password')).toHaveValue('')
})

it('says that the key still has its password', async () => {
  answerExport({ fileName: 'web.pem', content: pem('ENCRYPTED PRIVATE KEY') })
  renderWithProviders(<CertificatesPage />)
  await clickDownload('web')
  await enterPassword()
  expect(await screen.findByRole('status')).toHaveTextContent(/still protected with its own password/)
  expect(screen.getByRole('status')).not.toHaveTextContent(/plain text/)
})

it.each([
  [403, 'Wrong password.'],
  [409, "The certificate can't be downloaded. Its private key doesn't belong to its certificate."],
])('downloads nothing after a %i', async (status, error) => {
  answerExport({ error }, status)
  renderWithProviders(<CertificatesPage />)
  await clickDownload('web')
  await enterPassword()
  expect(await screen.findByText(error)).toBeInTheDocument()
  expect(downloadTextFile).not.toHaveBeenCalled()
})

it('downloads nothing after the page was left', async () => {
  let answer = () => {}
  server.use(
    http.post('/api/pki/export', async () => {
      await new Promise<void>((resolve) => (answer = resolve))
      return HttpResponse.json({ fileName: 'web.pem', content: pem('PRIVATE KEY') })
    }),
  )
  const { unmount } = renderWithProviders(<CertificatesPage />)
  await clickDownload('web')
  await enterPassword()
  unmount()
  await act(async () => {
    answer()
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
  expect(downloadTextFile).not.toHaveBeenCalled()
})

it('says why there is nothing to download, without asking for the password', async () => {
  usePendingChangesStore.setState({ changes: [change('set', 'new', 'certificate'), change('delete', 'old')] })
  renderWithProviders(<CertificatesPage />)
  for (const [name, reason] of [
    ['nokey', /^nokey has no private key on the router/],
    ['acme', /ACME/],
    ['new', /only in the queue/],
  ] as const) {
    await clickDownload(name)
    expect(screen.getByRole('status')).toHaveTextContent(reason)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  }
  expect(screen.queryByRole('button', { name: 'Download certificate old' })).not.toBeInTheDocument()
})

it('says that queued changes are not in the file', async () => {
  usePendingChangesStore.setState({ changes: [change('set', 'web', 'certificate')] })
  renderWithProviders(<CertificatesPage />)
  await clickDownload('web')
  expect(screen.getByLabelText('Your login password')).toHaveAccessibleDescription(/without your queued changes/)
})

it('drops the reason as soon as it is no longer true', async () => {
  let tree: object = PKI
  server.use(
    http.get('/api/config/tree', () => HttpResponse.json({ data: tree })),
    http.post('/api/config/commit', () => {
      tree = { certificate: { ...PKI.certificate, nokey: PKI.certificate.web, new: PKI.certificate.web } }
      return HttpResponse.json({ pendingConfirm: false })
    }),
  )
  const queued = [change('set', 'new', 'certificate'), change('set', 'new', 'private', 'key')]
  usePendingChangesStore.setState({ changes: queued })
  renderWithProviders(
    <>
      <CertificatesPage />
      <PendingChangesBar />
    </>,
  )
  await clickDownload('new')
  expect(screen.getByText(/only in the queue/)).toBeInTheDocument()
  act(() => usePendingChangesStore.setState({ changes: [] }))
  expect(screen.queryByText(/only in the queue/)).not.toBeInTheDocument()

  await clickDownload('nokey')
  expect(screen.getByText(/has no private key/)).toBeInTheDocument()
  act(() => usePendingChangesStore.setState({ changes: [change('delete', 'nokey')] }))
  expect(screen.queryByText(/has no private key/)).not.toBeInTheDocument()

  act(() => usePendingChangesStore.setState({ changes: [...queued, change('set', 'nokey', 'private', 'key')] }))
  await clickDownload('new')
  expect(screen.getByText(/only in the queue/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Commit' }))
  await waitFor(() => expect(usePendingChangesStore.getState().changes).toEqual([]))
  await waitFor(() => expect(screen.getAllByText('Private key')).toHaveLength(4))
  expect(screen.queryByText(/only in the queue|has no private key/)).not.toBeInTheDocument()
})

it.each([
  ['a queued removal of the key', 'web', change('delete', 'web', 'private')],
  ['queued ACME domains', 'nokey', change('set', 'nokey', 'acme', 'domain-name')],
])('lets the backend answer with %s, because only it knows the router', async (_, name, queued) => {
  const bodies = answerExport({ fileName: `${name}.pem`, content: pem('PRIVATE KEY') })
  usePendingChangesStore.setState({ changes: [queued] })
  renderWithProviders(<CertificatesPage />)
  await clickDownload(name)
  expect(screen.getByLabelText('Your login password')).toHaveAccessibleDescription(/without your queued changes/)
  await enterPassword()
  expect(await screen.findByRole('status')).toHaveTextContent(`Downloaded ${name}.pem.`)
  expect(bodies).toEqual([{ name, password: 'pw' }])
})

it('says nothing later about a download that was cancelled', async () => {
  usePendingChangesStore.setState({ changes: [change('delete', 'nokey', 'description')] })
  server.use(
    http.get('/api/config/tree', () =>
      HttpResponse.json({ data: { certificate: { nokey: { certificate: 'MIIB', description: 'x' } } } }),
    ),
  )
  renderWithProviders(<CertificatesPage />)
  await clickDownload('nokey')
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  act(() => usePendingChangesStore.setState({ changes: [] }))
  expect(screen.queryByText(/has no private key/)).not.toBeInTheDocument()
})
