import { describe, expect, it } from 'vitest'
import {
  blankContainerRegistryFormValues,
  containerRegistryFormToOps,
  containerRegistryToFormValues,
} from './containerRegistryForm'
import type { ContainerRegistry } from './containerTypes'

const path = (...rest: string[]) => ['container', 'registry', 'docker.io', ...rest]
const REGISTRY: ContainerRegistry = {
  name: 'docker.io',
  username: 'alice',
  hasPassword: true,
  disabled: false,
  insecure: false,
  mirror: { hostName: 'mirror.example.com', port: '5000' },
}

describe('containerRegistryFormToOps', () => {
  it('sets the registry itself if nothing else was entered', () => {
    expect(containerRegistryFormToOps('docker.io', undefined, blankContainerRegistryFormValues())).toEqual([
      { op: 'set', path: path() },
    ])
  })

  it('sets everything for a new registry', () => {
    const values = {
      username: 'alice',
      password: 'secret123',
      disabled: true,
      insecure: true,
      mirrorAddress: '192.0.2.10',
      mirrorHostName: '',
      mirrorPort: '5000',
      mirrorPath: '/v2',
    }
    expect(containerRegistryFormToOps('docker.io', undefined, values)).toEqual([
      { op: 'set', path: path('authentication', 'username'), value: 'alice' },
      { op: 'set', path: path('authentication', 'password'), value: 'secret123' },
      { op: 'set', path: path('disable') },
      { op: 'set', path: path('insecure') },
      { op: 'set', path: path('mirror', 'address'), value: '192.0.2.10' },
      { op: 'set', path: path('mirror', 'port'), value: '5000' },
      { op: 'set', path: path('mirror', 'path'), value: '/v2' },
    ])
  })

  it('queues nothing when unchanged, and only a new password if one is entered', () => {
    const values = containerRegistryToFormValues(REGISTRY)
    expect(containerRegistryFormToOps('docker.io', REGISTRY, values)).toEqual([])
    expect(containerRegistryFormToOps('docker.io', REGISTRY, { ...values, password: 'new' })).toEqual([
      { op: 'set', path: path('authentication', 'password'), value: 'new' },
    ])
  })

  it('deletes the login and the mirror as a whole', () => {
    const values = { ...blankContainerRegistryFormValues(), password: null }
    expect(containerRegistryFormToOps('docker.io', REGISTRY, values)).toEqual([
      { op: 'delete', path: path('authentication') },
      { op: 'delete', path: path('mirror') },
    ])
  })
})
