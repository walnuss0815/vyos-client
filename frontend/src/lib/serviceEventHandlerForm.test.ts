import { expect, it } from 'vitest'
import { BLANK_EVENT, eventToOps, parseEvents } from './serviceEventHandlerForm'

const PATH = ['service', 'event-handler', 'event', 'link-down']
const NODE = {
  event: {
    'link-down': {
      filter: { pattern: 'link down', 'syslog-identifier': 'kernel' },
      script: {
        path: '/config/scripts/notify.sh',
        environment: { LEVEL: { value: 'critical' }, API_TOKEN: { value: '••••••••' } },
      },
    },
  },
}

it('reads events, without values that are masked', () => {
  expect(parseEvents(undefined)).toEqual([])
  expect(parseEvents(NODE)).toEqual([
    {
      name: 'link-down',
      pattern: 'link down',
      syslogIdentifier: 'kernel',
      scriptPath: '/config/scripts/notify.sh',
      scriptArguments: '',
      environment: [
        { name: 'LEVEL', value: 'critical' },
        { name: 'API_TOKEN', value: undefined },
      ],
    },
  ])
})

it('queues the differences, also in the environment', () => {
  const [before] = parseEvents(NODE)
  expect(eventToOps('link-down', before, before)).toEqual([])
  const after = {
    ...before,
    syslogIdentifier: '',
    environment: [
      { name: 'API_TOKEN', value: 'new' },
      { name: 'SITE', value: 'A' },
    ],
  }
  expect(eventToOps('link-down', before, after)).toEqual([
    { op: 'delete', path: [...PATH, 'filter', 'syslog-identifier'] },
    { op: 'delete', path: [...PATH, 'script', 'environment', 'LEVEL'] },
    { op: 'set', path: [...PATH, 'script', 'environment', 'API_TOKEN', 'value'], value: 'new' },
    { op: 'set', path: [...PATH, 'script', 'environment', 'SITE', 'value'], value: 'A' },
  ])
})

it('adds an event in one go', () => {
  expect(eventToOps('up', undefined, { ...BLANK_EVENT, pattern: 'up', scriptPath: '/config/up.sh' })).toEqual([
    { op: 'set', path: ['service', 'event-handler', 'event', 'up', 'filter', 'pattern'], value: 'up' },
    { op: 'set', path: ['service', 'event-handler', 'event', 'up', 'script', 'path'], value: '/config/up.sh' },
  ])
})
