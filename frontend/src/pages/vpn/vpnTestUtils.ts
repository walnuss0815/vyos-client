import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'

const PKI = {
  certificate: {
    router: { certificate: 'MII', private: { key: '••••' } },
    'without-key': { certificate: 'MII' },
  },
  ca: { root: { certificate: 'MII' } },
  'key-pair': { own: { private: { key: '••••' }, public: { key: '••••' } }, theirs: { public: { key: '••••' } } },
}

const INTERFACES = { ethernet: { eth0: { address: 'dhcp' }, eth1: { address: '192.168.1.1/24' } }, vti: { vti0: {}, vti1: {} } }

/** Answers with this configuration, and with some certificates and keys. */
export function loadVpn(vpn: unknown, { interfaces = INTERFACES, protocols = {}, service = {} }: Record<string, unknown> = {}) {
  server.use(
    http.get('/api/config/tree', ({ request }) => {
      const path = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({ data: { vpn, interfaces, protocols, service, pki: PKI }[path ?? ''] ?? {} })
    }),
  )
}

export function resetQueue() {
  usePendingChangesStore.setState({ changes: [], droppedSecretPaths: [] })
  sessionStorage.clear()
}

export const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
/** What a reload of the page would bring back. */
export const storedQueue = () => sessionStorage.getItem('vyos-client-pending-changes')
export const queuedTexts = () => usePendingChangesStore.getState().changes.map((c) => c.summary?.text)

export const field = (name: string) => screen.getByRole('textbox', { name })
export const choice = (name: string) => screen.getByRole('combobox', { name })
export const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
export const check = (name: string) => userEvent.click(screen.getByRole('checkbox', { name }))
export const entry = (name: string) => within(screen.getByRole('group', { name }))

export async function openDrawer(button: string) {
  await userEvent.click((await screen.findAllByRole('button', { name: button }))[0])
  return within(await screen.findByRole('dialog'))
}
export const queueDrawer = () =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))

/** The texts of a section's table, without the buttons. */
export const cells = (section: string) =>
  within(screen.getByRole('region', { name: section }))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .slice(0, -1)
        .map((cell) => cell.textContent),
    )
