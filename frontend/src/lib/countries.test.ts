import { expect, it } from 'vitest'
import { COUNTRIES, countryName, findCountries } from './countries'

it('knows the names of all countries', () => {
  expect(COUNTRIES).toHaveLength(249)
  expect(COUNTRIES.filter(({ value, label }) => label === `${value.toUpperCase()} (${value.toUpperCase()})`)).toEqual([])
  expect(countryName('de')).toBe('Germany')
  // What a newer version of VyOS may accept.
  expect(countryName('something')).toBe('something')
})

it('finds countries by name and code', () => {
  expect(findCountries('DE')[0].label).toBe('Germany (DE)')
  expect(findCountries('germ')[0].value).toBe('de')
  expect(findCountries('cote d')[0].value).toBe('ci')
  expect(findCountries('').length).toBe(249)
  expect(findCountries('nowhere')).toEqual([])
})
