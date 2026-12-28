import { describe, expect, it } from 'vitest'
import { matchNtpSources } from './ntpSources'

const source = (name: string, truncated = false) => ({ name, truncated, state: 'combined' as const })

describe('matchNtpSources', () => {
  it('matches names and addresses', () => {
    const sources = [source('Time.example.com'), source('2001:db8::1'), source('192.0.2.1')]
    const { byServer, others } = matchNtpSources(['time.example.com', '2001:DB8:0::1', '192.0.2.10'], sources)
    expect([...byServer]).toEqual([
      ['time.example.com', sources[0]],
      ['2001:DB8:0::1', sources[1]],
    ])
    expect(others).toEqual([sources[2]])
  })

  it('matches a cut name only if it is clear', () => {
    const cut = source('time-a.region-1.compute.', true)
    const long = 'time-a.region-1.compute.example.com'
    expect(matchNtpSources([long, 'time-b.example.com'], [cut]).byServer.get(long)).toBe(cut)
    // Two servers for one source, and two sources for one server.
    expect(matchNtpSources([long, 'time-a.region-1.compute.example.net'], [cut]).others).toEqual([cut])
    expect(matchNtpSources([long], [cut, source(long)]).others).toHaveLength(2)
  })
})
