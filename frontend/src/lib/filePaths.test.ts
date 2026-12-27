import { describe, expect, it } from 'vitest'
import { breadcrumbs, fileAddress, filePath } from './filePaths'

const ROOTS = ['/config', '/var/log']

describe('file paths', () => {
  it('have an address, also with special characters', () => {
    expect(fileAddress('/config')).toBe('/files/config')
    expect(fileAddress('/config/a b/50%#1?')).toBe('/files/config/a%20b/50%25%231%3F')
    expect(filePath('config/a b/')).toBe('/config/a b')
    expect(filePath('')).toBe('/')
  })

  it('have breadcrumbs that start with the browsable directory', () => {
    expect(breadcrumbs('/var/log', ROOTS)).toEqual([{ label: '/var/log', path: '/var/log' }])
    expect(breadcrumbs('/var/log/nginx/a.log', ROOTS)).toEqual([
      { label: '/var/log', path: '/var/log' },
      { label: 'nginx', path: '/var/log/nginx' },
      { label: 'a.log', path: '/var/log/nginx/a.log' },
    ])
    expect(breadcrumbs('/configs/a', ROOTS)).toEqual([{ label: '/configs/a', path: '/configs/a' }])
  })
})
