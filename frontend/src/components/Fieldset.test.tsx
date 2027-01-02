import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import EntriesField from './EntriesField'
import Fieldset from './Fieldset'
import OptionalFieldset from './OptionalFieldset'

const HELP = 'Why it is here.'

it.each([
  ['Fieldset', <Fieldset key="a" legend="Group" help={HELP}>Fields</Fieldset>],
  ['OptionalFieldset', <OptionalFieldset key="a" legend="Group" help={HELP} empty>Fields</OptionalFieldset>],
  [
    'EntriesField',
    <EntriesField key="a" legend="Group" help={HELP} entryName="entry" entries={[]} onChange={() => {}} blank={() => ({})}>
      {() => null}
    </EntriesField>,
  ],
])('%s has its help next to the legend, and not in its name', (_, group) => {
  renderWithProviders(group)
  expect(within(screen.getByRole('group', { name: 'Group' })).getByRole('button', { name: HELP })).toBeInTheDocument()
})

it('does not fold or unfold with a click on the help', async () => {
  renderWithProviders(<OptionalFieldset legend="Group" help={HELP} empty>Fields</OptionalFieldset>)
  await userEvent.click(screen.getByRole('button', { name: HELP }))
  expect(screen.getByRole('button', { name: 'Group' })).toHaveAttribute('aria-expanded', 'false')
})
