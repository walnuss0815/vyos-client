import { describe, expect, it } from 'vitest'
import { search, searchIndex, type SearchItem } from './search'
import { searchEntries } from './searchEntries'

const item = (title: string, facts: SearchItem['facts'] = [], group = 'Firewall'): SearchItem => ({
  group,
  title,
  name: title.split(' ').at(-1)!,
  facts,
  to: '/',
})
const description = (value: string) => ({ label: '', value })

const titles = (items: SearchItem[], query: string) =>
  search(searchIndex(items), query).flatMap(({ results }) => results.map(({ title }) => title))

describe('search', () => {
  const rule = item('IPv4 WAN-IN rule 40', [description('Plex server'), { label: 'source address', value: '192.0.2.1' }])

  it.each(['plex', 'SERVER plex', '  rule   Plex ', 'wan-in 40', 'firewall 192.0.2'])('finds a rule by "%s"', (query) => {
    expect(titles([rule], query)).toEqual([rule.title])
  })

  it.each(['', ' ', 'plex nas', 'rule', 'wan-in', 'firewall'])('does not find it by "%s"', (query) => {
    expect(titles([rule], query)).toEqual([])
  })

  it('has exact names first, then starts of names and of words', () => {
    const items = [
      item('Zone myLAN'),
      item('Zone OTHER', [description('the LAN')]),
      item('Zone GUEST-LAN'),
      item('Zone LAN2'),
      item('Zone LAN'),
    ]
    expect(titles(items, 'lan')).toEqual(['Zone LAN', 'Zone LAN2', 'Zone GUEST-LAN', 'Zone OTHER', 'Zone myLAN'])
  })

  it('has the exact address before longer ones', () => {
    const address = (value: string) => [{ label: 'address', value }]
    const items = [item('Rule 1', address('192.0.2.10')), item('Rule 2', address('192.0.2.1'))]
    expect(titles(items, '192.0.2.1')).toEqual(['Rule 2', 'Rule 1'])
    items[1] = item('Rule 2', address('192.0.2.1/24'))
    expect(titles(items, '192.0.2.1')).toEqual(['Rule 2', 'Rule 1'])
  })

  it('orders the groups by their best result and counts what it leaves out', () => {
    const items = [...Array.from({ length: 8 }, (_, i) => item(`Zone web${i}`)), item('Container web', [], 'Container')]
    expect(search(searchIndex(items), 'web').map(({ label, results, more }) => [label, results.length, more])).toEqual([
      ['Container', 1, 0],
      ['Firewall', 5, 3],
    ])
  })

  it('shows the description and what was found', () => {
    const details = (query: string) => search(searchIndex([rule]), query)[0].results[0].details
    expect(details('40')).toEqual(['Plex server'])
    expect(details('plex')).toEqual(['Plex server'])
    expect(details('192.0.2.1')).toEqual(['Plex server', 'source address 192.0.2.1'])
  })

  it('treats special characters as text', () => {
    expect(titles([item('Zone a.*(b')], '.*(')).toEqual(['Zone a.*(b'])
    expect(titles([rule], '.*')).toEqual([])
  })

  it('stays fast with thousands of rules', () => {
    const rules = Object.fromEntries(
      Array.from({ length: 5000 }, (_, i) => [
        String(i + 1),
        { action: 'accept', description: `Rule for host ${i}`, source: { address: `10.0.${i >> 8}.${i & 255}` } },
      ]),
    )
    const index = searchIndex(searchEntries({ firewall: { ipv4: { name: { BIG: { rule: rules } } } } }))
    const start = performance.now()
    for (const query of ['h', 'ho', 'host', 'host 4', 'host 49', '10.0.19.1']) search(index, query)
    // About 20 ms. The limit only catches what would be much slower.
    expect(performance.now() - start).toBeLessThan(1000)
    expect(search(index, '10.0.19.135')[0].results[0].title).toBe('IPv4 BIG rule 5000')
  })
})
