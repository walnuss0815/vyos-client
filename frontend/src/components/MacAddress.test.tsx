import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { renderWithProviders } from '../test/testUtils'
import MacAddress from './MacAddress'

it('is one element, so that a flex parent keeps the vendor below the address', () => {
  renderWithProviders(
    <div data-testid="parent">
      <MacAddress mac="b8:27:eb:00:00:01" vendor="Raspberry Pi Foundation" />
    </div>,
  )
  const parent = screen.getByTestId('parent')
  expect(parent.childNodes).toHaveLength(1)
  // Not a div: a narrow table puts the value inside a paragraph.
  expect(parent.firstElementChild?.tagName).toBe('SPAN')
  expect(parent).toHaveTextContent('b8:27:eb:00:00:01Raspberry Pi Foundation')
})
