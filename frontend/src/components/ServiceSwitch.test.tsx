import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { child, isFlagPresent } from '../lib/configTree'
import { describeEntry, groupChanges } from '../lib/describeChanges'
import { queuedConfig } from '../lib/queuedRows'
import { usePendingChangesStore } from '../store/pendingChanges'
import { renderWithProviders } from '../test/testUtils'
import ServiceSwitch from './ServiceSwitch'

const PATH = ['service', 'relay']
const DISABLE = [...PATH, 'disable']

function Page({
  relay,
  pausable = true,
  needsSettings = false,
  pauseNote,
  pauseWarning,
  locked,
}: {
  relay?: unknown
  pausable?: boolean
  needsSettings?: boolean
  pauseNote?: string
  pauseWarning?: string
  locked?: boolean
}) {
  const changes = usePendingChangesStore((s) => s.changes)
  const service = queuedConfig({ root: ['service'], tree: { relay }, changes }).node((tree) => {
    const node = child(tree, 'relay')
    return { enabled: node !== undefined, ...(pausable && { disabled: isFlagPresent(node, 'disable') }) }
  }, PATH)
  return (
    <ServiceSwitch
      name="relay"
      path={PATH}
      service={service}
      warning="Clients lose their addresses."
      pauseNote={pauseNote}
      pauseWarning={pauseWarning}
      locked={locked}
      start={needsSettings ? (onClose) => <button onClick={onClose}>Done</button> : undefined}
    >
      Settings
    </ServiceSwitch>
  )
}

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const state = () => within(screen.getByRole('group', { name: 'relay' }))
const buttons = () => state().getAllByRole('button').map((b) => b.textContent)
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const queuedTexts = () => groupChanges(usePendingChangesStore.getState().changes).map((entry) => describeEntry(entry))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('ServiceSwitch', () => {
  it('switches on a service that needs no settings', async () => {
    renderWithProviders(<Page />)
    expect(state().getByText('Off')).toBeInTheDocument()
    expect(screen.queryByText('Settings')).not.toBeInTheDocument()

    await click('Switch on relay')
    expect(queuedOps()).toEqual([{ op: 'set', path: PATH }])
    expect(queuedTexts()).toEqual([{ kind: 'new', text: 'relay' }])
    expect(state().getByText('On')).toBeInTheDocument()
    expect(state().getByText('New')).toBeInTheDocument()
    expect(screen.getByText('Settings')).toBeInTheDocument()
  })

  it('opens the form if the service needs settings', async () => {
    renderWithProviders(<Page needsSettings />)
    await click('Switch on relay')
    expect(queuedOps()).toEqual([])
    await click('Done')
    expect(screen.queryByRole('button', { name: 'Done' })).not.toBeInTheDocument()
  })

  it('pauses and resumes', async () => {
    renderWithProviders(<Page relay={{}} />)
    await click('Pause relay')
    expect(state().getByText('Paused')).toBeInTheDocument()
    expect(state().getByText('Changed')).toBeInTheDocument()
    expect(screen.getByText('Settings')).toBeInTheDocument()

    await click('Resume relay')
    expect(state().getByText('On')).toBeInTheDocument()
    expect(state().queryByText('Changed')).not.toBeInTheDocument()
    expect(queuedOps()).toEqual([
      { op: 'set', path: DISABLE },
      { op: 'delete', path: DISABLE },
    ])
  })

  it('asks before it pauses if something else stops, but not before it resumes', async () => {
    renderWithProviders(<Page relay={{}} pauseNote="The pool stops too." />)
    await click('Pause relay')
    const dialog = within(screen.getByRole('dialog', { name: 'Pause relay?' }))
    expect(dialog.getByText('The pool stops too.')).toBeInTheDocument()
    expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    expect(queuedOps()).toEqual([])

    await userEvent.click(dialog.getByRole('button', { name: 'Pause' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: DISABLE }])
    expect(state().getByText('Paused')).toBeInTheDocument()

    await click('Resume relay')
    expect(queuedOps()).toEqual([
      { op: 'set', path: DISABLE },
      { op: 'delete', path: DISABLE },
    ])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('asks with a red warning before a pause that costs access, and only for that', async () => {
    renderWithProviders(<Page relay={{}} pauseWarning="You lose access to this app." />)
    await click('Pause relay')
    const dialog = within(screen.getByRole('dialog', { name: 'Pause relay?' }))
    expect(dialog.getByRole('alert')).toHaveTextContent('You lose access to this app.')
    expect(queuedOps()).toEqual([])
    await userEvent.click(dialog.getByRole('button', { name: 'Pause' }))
    expect(queuedOps()).toEqual([{ op: 'set', path: DISABLE }])
  })

  it("can't be paused or removed while the data for its question loads, and closes the question", async () => {
    const { rerender } = renderWithProviders(<Page relay={{}} pauseWarning="You lose access to this app." />)
    await click('Pause relay')
    expect(screen.getByRole('dialog', { name: 'Pause relay?' })).toBeInTheDocument()
    rerender(<Page relay={{}} pauseWarning="You lose access to this app." locked />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pause relay' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove relay' })).toBeDisabled()
    expect(queuedOps()).toEqual([])
  })

  it('offers no pause without the option', () => {
    renderWithProviders(<Page relay={{}} pausable={false} />)
    expect(buttons()).toEqual(['Remove'])
  })

  it('asks before it removes a service, which can be restored', async () => {
    renderWithProviders(<Page relay={{}} />)
    await click('Remove relay')
    const dialog = within(screen.getByRole('dialog', { name: 'Remove relay?' }))
    expect(dialog.getByText('Clients lose their addresses.')).toBeInTheDocument()
    expect(queuedOps()).toEqual([])
    await userEvent.click(dialog.getByRole('button', { name: 'Remove' }))

    expect(queuedOps()).toEqual([{ op: 'delete', path: PATH }])
    expect(state().getByText('Off')).toBeInTheDocument()
    expect(state().getByText('To be deleted')).toBeInTheDocument()
    expect(buttons()).toEqual(['Restore'])

    await click('Restore relay')
    expect(queuedOps()).toEqual([])
    expect(state().getByText('On')).toBeInTheDocument()
  })

  it('keeps the focus in its bar when the button that was used is gone', async () => {
    renderWithProviders(<Page />)
    await click('Switch on relay')
    expect(screen.getByRole('button', { name: 'Pause relay' })).toHaveFocus()
    await click('Remove relay')
    await click('Remove')
    expect(screen.getByRole('button', { name: 'Switch on relay' })).toHaveFocus()
  })

  it('keeps the focus in its bar after a removal and its undo', async () => {
    renderWithProviders(<Page relay={{}} />)
    await click('Remove relay')
    await click('Remove')
    expect(screen.getByRole('button', { name: 'Restore relay' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'Pause relay' })).toHaveFocus()
  })

  it('drops a new service from the queue', async () => {
    renderWithProviders(<Page />)
    await click('Switch on relay')
    await click('Remove relay')
    await click('Remove')
    expect(queuedOps()).toEqual([])
    expect(buttons()).toEqual(['Switch on'])
  })
})

it('is scrolled to if the address names it', () => {
  const scrolled = vi.fn()
  Element.prototype.scrollIntoView = scrolled
  renderWithProviders(<Page />, { route: '/service#other' })
  expect(scrolled).not.toHaveBeenCalled()
  renderWithProviders(<Page />, { route: '/service#relay' })
  expect(scrolled).toHaveBeenCalledOnce()
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
})

it('keeps the focus away from the buttons of another service', async () => {
  const on = { enabled: true, disabled: false, committed: { enabled: true, disabled: false } }
  function Two() {
    const changes = usePendingChangesStore((s) => s.changes)
    const isRemoved = (name: string) => changes.some(({ op }) => op.op === 'delete' && op.path.at(-1) === name)
    return (
      <main id="content" tabIndex={-1}>
        {['a', 'b'].map((name) => (
          <ServiceSwitch
            key={name}
            name={name}
            path={['service', name]}
            service={isRemoved(name) ? { ...on, enabled: false, queued: 'deleted' } : on}
          />
        ))}
      </main>
    )
  }
  renderWithProviders(<Two />)
  await click('Remove b')
  await click('Remove')
  expect(screen.getByRole('button', { name: 'Restore b' })).toHaveFocus()
})
