import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import SelectField from './SelectField'

it('shows a value that it does not know', () => {
  renderWithProviders(
    <SelectField label="Speed" options={['9600']} empty="Default" value="1234" onChange={() => {}} hint="In baud." />,
  )
  expect(screen.getByRole('combobox', { name: 'Speed' })).toHaveDisplayValue('1234')
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Default', '9600', '1234'])
})

it('shows the label of a locked value as text that can only be read', () => {
  renderWithProviders(
    <SelectField label="Type" options={['a']} labels={{ a: 'First' }} empty="None" value="a" onChange={() => {}} locked />,
  )
  const field = screen.getByRole('textbox', { name: 'Type' })
  expect(field).toHaveValue('First')
  expect(field).toHaveAttribute('readonly')
})

it('has no empty option if there always is a value', () => {
  renderWithProviders(<SelectField label="Family" options={['a', 'b']} value="a" onChange={() => {}} />)
  expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['a', 'b'])
})
