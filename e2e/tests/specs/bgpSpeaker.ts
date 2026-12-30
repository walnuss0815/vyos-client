import net from 'node:net'
import type { AddressInfo } from 'node:net'

/** Address families as BGP numbers them (AFI and SAFI). */
export const FAMILIES = {
  ipv4Labeled: [1, 4],
  ipv4Vpn: [1, 128],
  ipv4Flowspec: [1, 133],
  evpn: [25, 70],
} as const

const AS = 65011

const u16 = (n: number) => [n >> 8, n & 255]
const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 65535)]

function message(type: number, body: number[] | Buffer = []): Buffer {
  return Buffer.from([...Array<number>(16).fill(255), ...u16(19 + body.length), type, ...body])
}

/** An update that announces one route from AS 65011. `nextHop` and `route` are
 * in the format of the family, `community` is an extended community. */
export function route(
  [afi, safi]: readonly [number, number],
  nextHop: number[],
  prefix: number[],
  community: number[] = [],
): Buffer {
  const attribute = (flags: number, type: number, value: number[]) => [flags, type, value.length, ...value]
  const attributes = [
    ...attribute(0x40, 1, [0]),
    ...attribute(0x40, 2, [2, 1, ...u32(AS)]),
    ...(community.length > 0 ? attribute(0xc0, 16, community) : []),
    ...attribute(0x80, 14, [...u16(afi), safi, nextHop.length, ...nextHop, 0, ...prefix]),
  ]
  return message(2, [0, 0, ...u16(attributes.length), ...attributes])
}

/**
 * A BGP neighbor in AS 65011 on this machine, which the VM reaches at QEMU's
 * address 10.0.2.2. VyOS only allows some address families outside of a VRF, so
 * the VM can't be its own neighbor for them.
 */
export async function startBgpSpeaker(families: (readonly [number, number])[], routes: Buffer[]) {
  const received: string[] = []
  const sockets = new Set<net.Socket>()
  const capabilities = [...families.flatMap(([afi, safi]) => [1, 4, ...u16(afi), 0, safi]), 65, 4, ...u32(AS)]
  const open = message(1, [
    4, ...u16(AS), ...u16(180), 192, 0, 2, 99, capabilities.length + 2, 2, capabilities.length, ...capabilities,
  ])

  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0)
    let isUp = false
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => socket.destroy())
    socket.write(open)
    socket.on('data', (data) => {
      buffer = Buffer.concat([buffer, data])
      while (buffer.length >= 19 && buffer.length >= buffer.readUInt16BE(16)) {
        const length = buffer.readUInt16BE(16)
        const type = buffer[18]
        if (type === 1) socket.write(message(4))
        if (type === 2) received.push(buffer.subarray(19, length).toString('hex'))
        if (type === 4) {
          // Answers each keepalive with one, and the first with the routes.
          socket.write(message(4))
          if (!isUp) for (const update of routes) socket.write(update)
          isUp = true
        }
        buffer = buffer.subarray(length)
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

  return {
    port: (server.address() as AddressInfo).port,
    /** Whether an update has arrived that matches, as hexadecimal digits. */
    hasReceived: (pattern: RegExp) => received.some((update) => pattern.test(update)),
    /** Forgets what has arrived. */
    clear: () => received.splice(0),
    stop() {
      for (const socket of sockets) socket.destroy()
      server.close()
    },
  }
}
