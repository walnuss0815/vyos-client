import { describe, expect, it } from 'vitest'
import { containersWithImage, isImageOf, unusedImages } from './containerImageMatch'
import { blankContainerDefinition, type ContainerDefinition } from './containerTypes'
import type { ContainerImage } from './vyosApi'

const image = (tag: string, containers = 0): ContainerImage => ({
  id: 'sha256:0123456789abcdef0123456789abcdef',
  tags: [tag],
  sizeBytes: 0,
  containers,
  createdAt: 0,
})
const container = (name: string, ref?: string): ContainerDefinition => ({
  name,
  ...blankContainerDefinition(),
  image: ref,
})
const NGINX = image('docker.io/library/nginx:latest')

describe('isImageOf', () => {
  it.each(['docker.io/library/nginx:latest', 'nginx:latest', 'nginx', 'library/nginx', '0123456789ab'])(
    'finds the image for %s',
    (ref) => expect(isImageOf(ref, NGINX)).toBe(true),
  )

  it.each(['nginx:1.27', 'ginx', 'quay.io/library/nginx', '0123'])('does not take it for %s', (ref) =>
    expect(isImageOf(ref, NGINX)).toBe(false),
  )

  it('knows a port from a tag', () => {
    expect(isImageOf('localhost:5000/app', image('localhost:5000/app:latest'))).toBe(true)
  })
})

describe('containersWithImage', () => {
  it('names each container once', () => {
    const containers = [container('web', 'nginx'), container('web', 'nginx:latest'), container('db', 'postgres')]
    expect(containersWithImage(NGINX, containers)).toEqual(['web'])
  })
})

describe('unusedImages', () => {
  const REDIS = image('docker.io/library/redis:7')
  const UNTAGGED = image('<none>')

  it('leaves out what is configured, in any spelling', () => {
    expect(unusedImages([NGINX, REDIS, UNTAGGED], [container('web', 'nginx'), container('x')])).toEqual([REDIS, UNTAGGED])
  })

  it('leaves out what a container on the router has, whatever the configuration says', () => {
    expect(unusedImages([image('docker.io/library/redis:7', 1)], [])).toEqual([])
  })

  it('leaves out every image that a digest could mean', () => {
    const pinned = [container('web', 'docker.io/library/nginx@sha256:abcd')]
    expect(unusedImages([NGINX, REDIS, UNTAGGED], pinned)).toEqual([REDIS])
  })
})
