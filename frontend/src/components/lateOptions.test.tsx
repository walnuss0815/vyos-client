import type { QueryClient } from '@tanstack/react-query'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { entryOps, fieldOps } from '../lib/configOps'
import { fieldOf } from '../lib/formFields'
import { plainFormat } from '../lib/interfaceConfigForm'
import type { ConfigOp } from '../lib/vyosApi'
import NtpPage from '../pages/service/NtpPage'
import { usePendingChangesStore } from '../store/pendingChanges'
import { server } from '../test/mocks/server'
import { fill, optionTree, renderWithProviders } from '../test/testUtils'
import EntriesField from './EntriesField'
import EntryDrawer from './EntryDrawer'
import InterfaceForm from './interfaces/InterfaceForm'
import LoadState from './LoadState'
import SettingsForm from './SettingsForm'
import TextField from './TextField'

// The list of options arrives while a form is open, after an update of VyOS or
// because there was none before.

interface Check {
  name: string
  timeout: string
}
interface Values {
  name: string
  port: string
  speed: string
  card: { ring: string }
  checks: Check[]
}

const BLANK: Values = { name: '', port: '', speed: '', card: { ring: '' }, checks: [] }
const toOps = (path: string[], before: Values, after: Values): ConfigOp[] => [
  ...fieldOps<Pick<Values, 'port' | 'speed'>>(path, before, after, { port: ['port'], speed: ['speed'] }),
  ...fieldOps([...path, 'card'], before.card, after.card, { ring: ['ring'] }),
  ...entryOps<Check, 'name'>({
    path: [...path, 'check'],
    id: 'name',
    before: before.checks,
    after: after.checks,
    blank: { timeout: '' },
    fields: { timeout: ['timeout'] },
  }),
]

const queued = () => usePendingChangesStore.getState().changes.map(({ op }) => op)
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const field = (label: RegExp) => screen.getByLabelText(label)
const arrive = async (queryClient: QueryClient, ...paths: string[]) => {
  await act(async () => {
    queryClient.setQueryData(['router-options'], { version: '1.5-rolling', options: optionTree(paths) })
    // TanStack Query tells the components a moment later.
    await new Promise((resolve) => setTimeout(resolve))
  })
}

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('SettingsForm', () => {
  function Form({ saved }: { saved: Values }) {
    return (
      <LoadState loaded isError={false} error="">
        <SettingsForm target="Demo" saved={saved} committed={saved} toOps={(before, after) => toOps(['demo'], before, after)}>
          {(form) => {
            const { values, update, hasField } = form
            const ring = fieldOf({ values: values.card, update: (_, ring) => update('card', { ring }), hasField })
            return (
              <>
                <TextField label="Port" {...fieldOf(form)('port')} />
                <TextField label="Speed" {...fieldOf(form)('speed')} />
                {/* Doesn't hide by mistake. */}
                <TextField label="Forgotten" value={values.speed} onChange={(speed) => update('speed', speed)} />
                <TextField label="Ring" {...ring('ring')} />
                <EntriesField
                  legend="Checks"
                  entryName="check"
                  entries={values.checks}
                  onChange={(checks) => update('checks', checks)}
                  blank={() => ({ name: 'b', timeout: '' })}
                >
                  {(check, change) => (
                    <TextField
                      label={`Timeout of ${check.name}`}
                      value={check.timeout}
                      onChange={(timeout) => change({ timeout })}
                      hidden={!hasField(check, 'timeout')}
                    />
                  )}
                </EntriesField>
              </>
            )
          }}
        </SettingsForm>
      </LoadState>
    )
  }

  it('takes back only what was entered in fields that are gone', async () => {
    const { queryClient } = renderWithProviders(<Form saved={{ ...BLANK, speed: '10', checks: [{ name: 'a', timeout: '' }] }} />)
    await screen.findByLabelText('Port')
    await fill(field(/^Port/), '1')
    await fill(field(/^Speed/), '1000')
    await fill(field(/^Ring/), '512')
    await fill(field(/^Timeout of a/), '5')
    await click('Add check')
    await fill(field(/^Timeout of b/), '6')

    await arrive(queryClient, 'demo port', 'demo check * other')
    for (const label of [/^Speed/, /^Ring/, /^Timeout/]) expect(screen.queryByLabelText(label)).not.toBeInTheDocument()
    expect(field(/^Forgotten/)).toHaveValue('10')
    await click('Queue changes')
    expect(queued()).toEqual([
      { op: 'set', path: ['demo', 'port'], value: '1' },
      { op: 'set', path: ['demo', 'check', 'b'] },
    ])
  })

  it('has nothing left to queue if that was all, but does not swallow later input', async () => {
    const { queryClient } = renderWithProviders(<Form saved={BLANK} />)
    await screen.findByLabelText('Port')
    await fill(field(/^Speed/), '1000')
    expect(screen.getByText('Your input is not queued yet.')).toBeInTheDocument()
    await arrive(queryClient, 'demo port')
    expect(screen.queryByText('Your input is not queued yet.')).not.toBeInTheDocument()

    await fill(field(/^Forgotten/), '1000')
    await click('Queue changes')
    expect(queued()).toEqual([{ op: 'set', path: ['demo', 'speed'], value: '1000' }])
  })

  it('keeps an entry with a value that was there before', async () => {
    const saved = { ...BLANK, checks: [{ name: 'a', timeout: '5' }] }
    const { queryClient } = renderWithProviders(<Form saved={saved} />)
    await screen.findByLabelText('Port')
    await click('Add check')
    await arrive(queryClient, 'demo port', 'demo check * other')
    await click('Queue changes')
    expect(queued()).toEqual([{ op: 'set', path: ['demo', 'check', 'b'] }])
  })
})

describe('EntryDrawer', () => {
  const open = (entry?: Values, onClose = () => {}) =>
    renderWithProviders(
      <LoadState loaded isError={false} error="">
        <EntryDrawer
          noun="demo"
          entry={entry}
          blank={{ ...BLANK, port: '80', speed: '1000' }}
          rows={[]}
          toOps={(before, after) => toOps(['demo', after.name], before ?? BLANK, after)}
          onClose={onClose}
        >
          {(form) => (
            <>
              <TextField label="Port" {...fieldOf(form)('port')} />
              <TextField label="Speed" {...fieldOf(form)('speed')} />
            </>
          )}
        </EntryDrawer>
      </LoadState>,
    )

  it('does not queue the default of a hidden field for a new entry', async () => {
    const { queryClient } = open()
    await screen.findByLabelText('Speed')
    await arrive(queryClient, 'demo * port')
    await fill(field(/^Name/), 'a')
    await click('Queue changes')
    expect(queued()).toEqual([{ op: 'set', path: ['demo', 'a', 'port'], value: '80' }])
  })

  it('closes without a question if nothing was entered', async () => {
    const onClose = vi.fn()
    const { queryClient } = open(undefined, onClose)
    await screen.findByLabelText('Speed')
    await arrive(queryClient, 'demo * port')
    await click('Cancel')
    expect(onClose).toHaveBeenCalled()
  })

  it('leaves the value of an existing entry as it is', async () => {
    const { queryClient } = open({ ...BLANK, name: 'a', speed: '10' })
    await screen.findByLabelText('Speed')
    await fill(field(/^Speed/), '1000')
    await fill(field(/^Port/), '1')
    await arrive(queryClient, 'demo * port')
    await click('Queue changes')
    expect(queued()).toEqual([{ op: 'set', path: ['demo', 'a', 'port'], value: '1' }])
  })
})

it('InterfaceForm takes back what is in hidden fields, also defaults', async () => {
  const onClose = vi.fn()
  const { queryClient } = renderWithProviders(
    <LoadState loaded isError={false} error="">
      <InterfaceForm
        kind="demo"
        format={{ ...plainFormat, blank: { ...plainFormat.blank, mac: '00:53:00:12:34:56' } }}
        initialName="demo0"
        checkName={() => undefined}
        path={(name) => ['interfaces', 'demo', name]}
        target={(name) => `demo ${name}`}
        onClose={onClose}
      />
    </LoadState>,
  )
  await screen.findByLabelText('MAC address')
  await fill(field(/^MTU/), '1400')
  await fill(field(/^Description/), 'LAN')
  await arrive(queryClient, 'interfaces demo * description')
  expect(screen.queryByLabelText('MTU')).not.toBeInTheDocument()
  await click('Queue changes')
  expect(queued()).toEqual([{ op: 'set', path: ['interfaces', 'demo', 'demo0', 'description'], value: 'LAN' }])
})

it('a drawer with a state of its own does the same', async () => {
  server.use(http.get('/api/config/tree', () => HttpResponse.json({ data: { ntp: { server: { a: { prefer: {} } } } } })))
  const { queryClient } = renderWithProviders(<NtpPage />)
  await userEvent.click(await screen.findByRole('button', { name: 'Edit NTP server a' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Interleaved mode' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Preferred' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Encrypted with NTS' }))
  await arrive(queryClient, 'service ntp server * nts')
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Queue changes' }))
  expect(queued()).toEqual([{ op: 'set', path: ['service', 'ntp', 'server', 'a', 'nts'] }])
})
