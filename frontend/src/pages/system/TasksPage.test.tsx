import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { taskPath } from '../../lib/systemTaskForm'
import { usePendingChangesStore } from '../../store/pendingChanges'
import { server } from '../../test/mocks/server'
import { fill, renderWithProviders } from '../../test/testUtils'
import TasksPage from './TasksPage'

const SYSTEM = {
  'task-scheduler': {
    task: {
      backup: { 'crontab-spec': '30 3 * * *', executable: { path: '/config/b.sh', arguments: '-x' } },
      check: { interval: '2h', executable: { path: '/config/c.sh' } },
    },
  },
}

const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const field = (name: string) => screen.getByRole('textbox', { name })
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: SYSTEM })))
})

async function open(button?: string) {
  renderWithProviders(<TasksPage />)
  await screen.findByRole('row', { name: /^backup/ })
  if (button) await click(button)
}

describe('TasksPage', () => {
  it('lists the tasks and warns that they have full rights', async () => {
    await open()
    expect(screen.getByRole('row', { name: /^backup 30 3 \* \* \* \/config\/b\.sh -x/ })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /^check every 2 hours \/config\/c\.sh/ })).toBeInTheDocument()
    expect(screen.getByText(/as root and with full rights/)).toBeInTheDocument()
  })

  it('adds a task with an interval', async () => {
    await open('Add task')
    await click('Queue changes')
    expect(field('Name')).toHaveAccessibleDescription('Enter a name.')
    expect(field('Program')).toHaveAccessibleDescription('Enter a program.')
    expect(field('Every')).toHaveAccessibleDescription('Enter a number.')

    await fill(field('Name'), 'new')
    await fill(field('Program'), '/config/n.sh')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Unit' }), 'hours')
    await fill(field('Every'), '25')
    expect(field('Every')).toHaveAccessibleDescription('Enter a number from 1 to 24.')
    await fill(field('Every'), '6')
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'set', path: taskPath('new', 'interval'), value: '6h' },
      { op: 'set', path: taskPath('new', 'executable', 'path'), value: '/config/n.sh' },
    ])
  })

  it('changes the schedule to certain times, and warns about what cron can not read', async () => {
    await open('Edit task check')
    await userEvent.click(screen.getByRole('radio', { name: 'At certain times' }))
    await fill(field('Times'), 'at noon')
    expect(screen.getByText(/none of the tasks may run/)).toBeInTheDocument()
    await fill(field('Times'), '0 12 * * *')
    expect(screen.queryByText(/none of the tasks may run/)).not.toBeInTheDocument()
    await click('Queue changes')
    expect(queuedOps()).toEqual([
      { op: 'delete', path: taskPath('check', 'interval') },
      { op: 'set', path: taskPath('check', 'crontab-spec'), value: '0 12 * * *' },
    ])
  })

  it('deletes a task', async () => {
    await open('Delete task backup')
    expect(queuedOps()).toEqual([{ op: 'delete', path: taskPath('backup') }])
  })
})
