import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import QrCode from './QrCode'

it('draws a text as a square code with a light border', () => {
  render(<QrCode text="[Interface]" label="Configuration" />)
  const code = screen.getByRole('img', { name: 'Configuration' })
  // The smallest code has 21 squares, and the border 4 on each side.
  expect(code).toHaveAttribute('viewBox', '0 0 29 29')
  const path = code.querySelector('path')!.getAttribute('d')!
  // The first corner of the marker at the top left.
  expect(path.startsWith('M4 4h1v1h-1z')).toBe(true)
})
