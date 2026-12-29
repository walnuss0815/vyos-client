import { expect, it } from 'vitest'
import { parseRedistributions, redistributionPath, redistributionToOps } from './redistributionForm'

const PATH = ['protocols', 'ospf', 'redistribute']

it('reads sources, also other routing tables', () => {
  expect(parseRedistributions({ static: { metric: '5', 'metric-type': '1' }, table: { '100': { metric: '7', 'route-map': 'FILTER' } } })).toEqual([
    { source: 'static', metric: '5', metricType: '1', routeMap: '' },
    { source: 'table 100', metric: '7', metricType: '', routeMap: 'FILTER' },
  ])
  expect(redistributionPath(PATH, 'table 100')).toEqual([...PATH, 'table', '100'])
  expect(parseRedistributions(undefined)).toEqual([])
})

it('adds a source with and without a metric, and changes one', () => {
  const plain = { source: 'static', metric: '', metricType: '', routeMap: '' }
  expect(redistributionToOps(PATH, undefined, plain)).toEqual([{ op: 'set', path: [...PATH, 'static'] }])
  const full = { source: 'static', metric: '5', metricType: '1', routeMap: 'FILTER' }
  expect(redistributionToOps(PATH, plain, full)).toEqual([
    { op: 'set', path: [...PATH, 'static', 'metric'], value: '5' },
    { op: 'set', path: [...PATH, 'static', 'metric-type'], value: '1' },
    { op: 'set', path: [...PATH, 'static', 'route-map'], value: 'FILTER' },
  ])
  expect(redistributionToOps(PATH, full, plain)).toEqual([
    { op: 'delete', path: [...PATH, 'static', 'metric'] },
    { op: 'delete', path: [...PATH, 'static', 'metric-type'] },
    { op: 'delete', path: [...PATH, 'static', 'route-map'] },
  ])
})
