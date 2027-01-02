import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useMemo } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { asArray, asString, child } from '../lib/configTree'
import { fieldOps } from '../lib/configOps'
import { describeEntry } from '../lib/describeChanges'
import { queuedConfig } from '../lib/queuedRows'
import { queueChanges, usePendingChangesStore } from '../store/pendingChanges'
import { useUnqueuedInputStore } from '../store/unqueuedInput'
import { fill, renderWithProviders } from '../test/testUtils'
import EntriesField from './EntriesField'
import ListField from './ListField'
import SettingsForm from './SettingsForm'
import TextField from './TextField'

const PATH = ['service', 'ntp']
interface Values {
  port: string
  leap: string
  servers: string[]
}
const toOps = (before: Values, after: Values) =>
  fieldOps(PATH, before, after, { port: ['port'], leap: ['leap'], servers: ['server'] })
const parse = (service: unknown): Values => {
  const ntp = child(service, 'ntp')
  return {
    port: asString(child(ntp, 'port')) ?? '',
    leap: asString(child(ntp, 'leap')) ?? '',
    servers: asArray(child(ntp, 'server')),
  }
}

function Page({ ntp, onClose }: { ntp: unknown; onClose?: () => void }) {
  const changes = usePendingChangesStore((s) => s.changes)
  const { committed, ...saved } = useMemo(
    () => queuedConfig({ root: ['service'], tree: { ntp }, changes }).node(parse, PATH),
    [ntp, changes],
  )
  return (
    <SettingsForm target="NTP" saved={saved} committed={committed} toOps={toOps} onClose={onClose}>
      {({ values, update, submitted }) => (
        <>
          <TextField
            label="Port"
            value={values.port}
            onChange={(port) => update('port', port)}
            error={submitted && !values.port && 'Enter a port.'}
          />
          <TextField label="Leap" value={values.leap} onChange={(leap) => update('leap', leap)} />
          <ListField label="Servers" value={values.servers} onChange={(servers) => update('servers', servers)} />
        </>
      )}
    </SettingsForm>
  )
}

const NTP = { port: '123', server: 'a' }
const field = (name: string) => screen.getByRole('textbox', { name })
const button = (name: string) => screen.getByRole('button', { name })
const queuedOps = () => usePendingChangesStore.getState().changes.map((c) => c.op)
const setPort = (value: string) =>
  act(() => queueChanges([{ op: 'set', path: [...PATH, 'port'], value }], { kind: 'changed', text: '' }))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('SettingsForm', () => {
  it('queues only what was changed, and then shows that', async () => {
    renderWithProviders(<Page ntp={NTP} />)
    expect(button('Queue changes')).toHaveAttribute('aria-disabled', 'true')
    expect(screen.queryByText('Changes queued')).not.toBeInTheDocument()

    await fill(field('Port'), '124')
    expect(screen.getByText('Your input is not queued yet.')).toBeInTheDocument()
    await userEvent.click(button('Queue changes'))

    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'port'], value: '124' }])
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({ kind: 'changed', text: 'NTP settings' })
    expect(field('Port')).toHaveValue('124')
    expect(screen.getByText('Changes queued')).toBeInTheDocument()
    expect(screen.queryByText('Your input is not queued yet.')).not.toBeInTheDocument()
  })

  it('takes back a queued value that is set to the committed one', async () => {
    renderWithProviders(<Page ntp={NTP} />)
    setPort('124')
    expect(field('Port')).toHaveValue('124')
    await fill(field('Port'), '123')
    await userEvent.click(button('Queue changes'))

    expect(queuedOps().at(-1)).toEqual({ op: 'set', path: [...PATH, 'port'], value: '123' })
    expect(screen.queryByText('Changes queued')).not.toBeInTheDocument()
  })

  it('keeps the input when the data is refreshed, and updates the other fields', async () => {
    const { rerender } = renderWithProviders(<Page ntp={NTP} />)
    await fill(field('Port'), '124')
    rerender(<Page ntp={{ ...NTP, port: '125', leap: 'smear' }} />)
    expect(field('Port')).toHaveValue('124')
    expect(field('Leap')).toHaveValue('smear')

    await userEvent.click(button('Queue changes'))
    expect(queuedOps()).toEqual([{ op: 'set', path: [...PATH, 'port'], value: '124' }])
  })

  it('follows the queue when a change is discarded there', async () => {
    renderWithProviders(<Page ntp={NTP} />)
    await fill(field('Port'), '124')
    await userEvent.click(button('Queue changes'))
    act(() => usePendingChangesStore.getState().clear())
    expect(field('Port')).toHaveValue('123')
  })

  it('resets to what is queued', async () => {
    renderWithProviders(<Page ntp={NTP} />)
    setPort('124')
    await fill(field('Port'), '1')
    await userEvent.type(screen.getByRole('combobox', { name: 'Servers' }), 'b{Enter}')
    await userEvent.click(button('Reset'))
    expect(field('Port')).toHaveValue('124')
    expect(screen.queryByText('b')).not.toBeInTheDocument()
    expect(queuedOps()).toHaveLength(1)
  })

  it('shows errors at the field instead of queueing', async () => {
    renderWithProviders(<Page ntp={NTP} />)
    await fill(field('Leap'), 'smear')
    await userEvent.clear(field('Port'))
    await userEvent.click(button('Queue changes'))
    expect(field('Port')).toHaveAccessibleDescription('Enter a port.')
    expect(field('Port')).toHaveFocus()
    expect(queuedOps()).toEqual([])
  })

  it('counts as unqueued input only while there is some', async () => {
    const hasInput = () => useUnqueuedInputStore.getState().forms.length > 0
    renderWithProviders(<Page ntp={NTP} />)
    expect(hasInput()).toBe(false)
    await fill(field('Port'), '124')
    expect(hasInput()).toBe(true)
    await fill(field('Port'), '123')
    expect(hasInput()).toBe(false)
    await fill(field('Port'), '124')
    await userEvent.click(button('Queue changes'))
    expect(hasInput()).toBe(false)
  })

  it('switches something on, or closes with Cancel', async () => {
    const onClose = vi.fn()
    renderWithProviders(<Page ntp={undefined} onClose={onClose} />)
    expect(field('Port')).toHaveFocus()
    await userEvent.click(button('Cancel'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(queuedOps()).toEqual([])

    await fill(field('Port'), '123')
    await userEvent.click(button('Queue changes'))
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(describeEntry(usePendingChangesStore.getState().changes)).toEqual({ kind: 'new', text: 'NTP' })
  })
})

it('starts on the button of a list if that comes first', () => {
  renderWithProviders(
    <SettingsForm target="relay" saved={{}} committed={{}} toOps={() => []} onClose={() => {}}>
      {() => (
        <>
          <EntriesField legend="Interfaces" entryName="interface" entries={[]} onChange={() => {}} blank={() => ({})}>
            {() => null}
          </EntriesField>
          <input aria-label="Hops" />
        </>
      )}
    </SettingsForm>,
  )
  expect(button('Add interface')).toHaveFocus()
})
