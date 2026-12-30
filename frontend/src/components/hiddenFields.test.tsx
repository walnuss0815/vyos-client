import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { useOps } from '../hooks/useOps'
import { entryOps, fieldOps, type FieldPaths } from '../lib/configOps'
import { fieldOf } from '../lib/formFields'
import type { ConfigOp } from '../lib/vyosApi'
import { usePendingChangesStore } from '../store/pendingChanges'
import { fill, renderWithProviders, routerHas } from '../test/testUtils'
import OptionGroup from './bgp/OptionGroup'
import CheckField from './CheckField'
import CheckGroupField from './CheckGroupField'
import CountryField from './CountryField'
import EntriesField from './EntriesField'
import EntryDrawer from './EntryDrawer'
import Fieldset from './Fieldset'
import FlagSelectField from './FlagSelectField'
import InterfaceField from './InterfaceField'
import ListField from './ListField'
import LoadState from './LoadState'
import OptionalFieldset from './OptionalFieldset'
import SecretField from './SecretField'
import SelectField from './SelectField'
import SettingsForm from './SettingsForm'
import TextField from './TextField'

interface Check {
  name: string
  timeout: string
}
interface Values {
  name: string
  port: string
  speed: string
  nested: { rx: boolean; speed: string }
  checks: Check[]
}

const PATHS: FieldPaths<Omit<Values, 'nested' | 'checks' | 'name'>> = { port: ['port'], speed: ['speed'] }
const NESTED: FieldPaths<Values['nested']> = { rx: ['offload', 'rx'], speed: ['offload', 'speed'] }
const BLANK: Values = { name: '', port: '', speed: '', nested: { rx: false, speed: '' }, checks: [] }

const toOps = (path: string[], before: Values = BLANK, after: Values): ConfigOp[] => [
  // Copied, as many forms do.
  ...fieldOps(path, before, { ...after }, PATHS),
  ...fieldOps([...path, 'card'], before.nested, after.nested, NESTED),
  ...entryOps<Check, 'name'>({
    path: [...path, 'check'],
    id: 'name',
    before: before.checks,
    after: after.checks,
    blank: { timeout: '' },
    fields: { timeout: ['timeout'] },
  }),
]

const ALL = ['port', 'speed', 'card offload rx', 'card offload speed', 'check * timeout'].map((path) => `service demo ${path}`)
const without = (...paths: string[]) => routerHas(ALL.filter((path) => !paths.some((other) => path.startsWith(`service demo ${other}`))))

interface FormProps {
  saved?: Values
  base?: string[]
}

function Form({ saved = BLANK, base = ['service', 'demo'] }: FormProps) {
  return (
    <SettingsForm target="Demo" saved={saved} committed={saved} toOps={(before, after) => toOps(base, before, after)}>
      {(form) => {
        const { values, update, submitted, hasField } = form
        const field = fieldOf(form)
        const nested = fieldOf({
          values: values.nested,
          update: (key, value) => update('nested', { ...values.nested, [key]: value }),
          hasField,
        })
        return (
          <Stack>
            <TextField label="Port" {...field('port')} />
            <Fieldset legend="Speed group">
              <Text>The speed of the port.</Text>
              <TextField label="Speed" required {...field('speed')} error={submitted && !values.speed && 'Enter a speed.'} />
            </Fieldset>
            <OptionalFieldset legend="Card" empty={false}>
              <SimpleGrid>
                <CheckField label="Checksums" {...nested('rx')} />
                <TextField label="Card speed" {...nested('speed')} />
              </SimpleGrid>
            </OptionalFieldset>
            <EntriesField
              legend="Checks"
              entryName="check"
              entries={values.checks}
              onChange={(checks) => update('checks', checks)}
              blank={() => ({ name: '', timeout: '' })}
              hidden={!hasField(values, 'checks')}
            >
              {(check, change) => (
                <>
                  <TextField label="Check name" value={check.name} onChange={(name) => change({ name })} />
                  <TextField
                    label="Timeout"
                    value={check.timeout}
                    onChange={(timeout) => change({ timeout })}
                    hidden={!hasField(check, 'timeout')}
                  />
                </>
              )}
            </EntriesField>
          </Stack>
        )
      }}
    </SettingsForm>
  )
}

const queued = () => usePendingChangesStore.getState().changes.map(({ op }) => op)
const queue = () => userEvent.click(screen.getByRole('button', { name: 'Queue changes' }))
// Required fields have a star behind the label.
const labeled = (label: string) => screen.queryAllByLabelText(new RegExp(`^${label}( \\*)?$`))
const gone = (label: string) => waitFor(() => expect(labeled(label)).toEqual([]))

beforeEach(() => {
  usePendingChangesStore.setState({ changes: [] })
  sessionStorage.clear()
})

describe('a form on a router that lacks an option', () => {
  it('leaves out only its field, and a group without any other', async () => {
    without('speed')
    renderWithProviders(<Form />)
    await gone('Speed')
    expect(screen.queryByText('Speed group')).not.toBeInTheDocument()
    expect(screen.queryByText('The speed of the port.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Port')).toBeInTheDocument()
    // Another option with the same name in the form.
    expect(screen.getByLabelText('Card speed')).toBeInTheDocument()
  })

  it('goes by where this form writes', async () => {
    without('speed')
    renderWithProviders(<Form base={['service', 'other']} />)
    await gone('Port')
    expect(screen.queryByText('Card')).not.toBeInTheDocument()
    expect(screen.queryByText('Checks')).not.toBeInTheDocument()
  })

  it('keeps a group with another field', async () => {
    without('card offload rx')
    renderWithProviders(<Form />)
    await gone('Checksums')
    expect(screen.getByText('Card')).toBeInTheDocument()
    expect(screen.getByLabelText('Card speed')).toBeInTheDocument()
    expect(labeled('Speed')).toHaveLength(1)
  })

  it('leaves out lists and the fields of their entries', async () => {
    without('check')
    const { unmount } = renderWithProviders(<Form />)
    await waitFor(() => expect(screen.queryByText('Checks')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Add check' })).not.toBeInTheDocument()
    unmount()

    routerHas([...ALL.slice(0, 4), 'service demo check * other'])
    renderWithProviders(<Form saved={{ ...BLANK, checks: [{ name: 'a', timeout: '' }] }} />)
    await gone('Timeout')
    expect(screen.getByLabelText('Check name')).toBeInTheDocument()
  })

  it('can be submitted although the field is required, and leaves what is configured alone', async () => {
    without('speed')
    renderWithProviders(<Form saved={{ ...BLANK, port: '1', speed: '' }} />)
    await gone('Speed')
    await fill(screen.getByLabelText('Port'), '2')
    await queue()
    expect(queued()).toEqual([{ op: 'set', path: ['service', 'demo', 'port'], value: '2' }])

    usePendingChangesStore.setState({ changes: [] })
    renderWithProviders(<Form saved={{ ...BLANK, port: '1', speed: '9' }} base={['service', 'demo']} />)
    await waitFor(() => expect(screen.getAllByLabelText('Port')).toHaveLength(2))
    await gone('Speed')
    await fill(screen.getAllByLabelText('Port')[1], '3')
    await userEvent.click(screen.getAllByRole('button', { name: 'Queue changes' })[1])
    expect(queued()).toEqual([{ op: 'set', path: ['service', 'demo', 'port'], value: '3' }])
  })

  it('focuses the first error that is there', async () => {
    without('card')
    renderWithProviders(<Form />)
    await gone('Card speed')
    await fill(screen.getByLabelText('Port'), '2')
    await queue()
    expect(screen.getByLabelText(/^Speed/)).toHaveFocus()
    expect(queued()).toEqual([])
  })

  it('has all fields if the options are not known', async () => {
    routerHas(null)
    renderWithProviders(<Form />)
    await new Promise((resolve) => setTimeout(resolve, 100))
    for (const label of [/^Port/, /^Speed/, 'Checksums', 'Card speed']) expect(screen.getByLabelText(label)).toBeInTheDocument()
  })
})

describe('a drawer on a router that lacks an option', () => {
  it('does not queue what a new entry would start with', async () => {
    routerHas(['service demo * port'])
    renderWithProviders(
      <LoadState loaded isError={false} error="">
        <EntryDrawer
          noun="demo"
          blank={{ ...BLANK, port: '80', speed: '1000' }}
          rows={[]}
          toOps={(before, after) => toOps(['service', 'demo', after.name], before, after)}
          onClose={() => {}}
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
    await screen.findByLabelText('Port')
    expect(labeled('Speed')).toEqual([])
    await fill(screen.getByLabelText(/^Name/), 'a')
    await queue()
    expect(queued()).toEqual([{ op: 'set', path: ['service', 'demo', 'a', 'port'], value: '80' }])
  })
})

it('useOps tells the same for a form with a state of its own', async () => {
  without('speed')
  function Own() {
    const { ops, hasField } = useOps(() => toOps(['service', 'demo'], BLANK, { ...BLANK, port: '1' }), () => {})
    return <p>{`${ops.length} ${hasField(BLANK, 'port')} ${hasField(BLANK, 'speed')} ${hasField(BLANK, 'name')}`}</p>
  }
  renderWithProviders(<Own />)
  expect(await screen.findByText('1 true false true')).toBeInTheDocument()
})

it('every field can be hidden', () => {
  const text = { label: 'Field', value: '', onChange: () => {}, hidden: true }
  const list = { ...text, value: [] }
  const { container } = renderWithProviders(
    <>
      <TextField {...text} />
      <SelectField {...text} options={[]} empty="none" />
      <CheckField {...text} value={false} />
      <ListField {...list} />
      <InterfaceField {...text} />
      <SecretField {...text} path={[]} isSet />
      <FlagSelectField label="Field" choices={{}} values={{}} onChange={() => {}} empty="none" hidden />
      <CheckGroupField {...list} options={['a']} />
      <CountryField {...list} />
      <EntriesField legend="Field" entryName="entry" entries={[]} onChange={() => {}} blank={() => ({})} hidden>
        {() => null}
      </EntriesField>
    </>,
  )
  expect(container).toBeEmptyDOMElement()
})

describe('a group', () => {
  const hidden = <TextField label="Gone" value="" onChange={() => {}} hidden />
  const shown = <TextField label="There" value="" onChange={() => {}} />

  it.each([
    ['all fields are hidden', <SimpleGrid key="a">{hidden}</SimpleGrid>, false],
    ['the only group inside is empty', <Fieldset key="b" legend="Inner">{hidden}</Fieldset>, false],
    ['one field is there', [hidden, shown].map((field, i) => <Stack key={i}>{field}</Stack>), true],
    ['it has only a text', <Alert key="c">Nothing to set.</Alert>, true],
  ])('if %s', (_, children, isThere) => {
    renderWithProviders(
      <>
        <Fieldset legend="First">{children}</Fieldset>
        <OptionalFieldset legend="Folded" empty>
          {children}
        </OptionalFieldset>
        <OptionGroup legend="Options" values={{ a: '' }} keys={['a']}>
          {children}
        </OptionGroup>
      </>,
    )
    for (const legend of ['First', 'Folded', 'Options']) expect(screen.queryAllByText(legend)).toHaveLength(isThere ? 1 : 0)
  })
})
