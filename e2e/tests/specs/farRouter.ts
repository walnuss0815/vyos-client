import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect } from '@playwright/test'
import { resetConfig } from './helpers'

const VETH = ['interfaces', 'virtual-ethernet']
const TASK = ['system', 'task-scheduler', 'task', 'e2e-far']

/**
 * A second router in a network namespace of the same VM, at the other end of a
 * virtual cable: VyOS runs some routing protocols only once and outside of VRFs,
 * so the script starts the routing service again. VyOS runs it as a scheduled
 * task. It reports the routes that it has learned until it is told to stop, and
 * then removes everything.
 */
const script = (address: string, { config, daemons }: FarRouterOptions) => `
N=e2efar; IN="ip netns exec $N"
[ -e /run/frr/$N ] && exit
install -d -o frr -g frr /run/frr/$N /etc/frr/$N /var/lib/frr/$N
ip netns add $N; ip link set veth82 netns $N
$IN ip link set lo up; $IN ip link set veth82 up
$IN ip addr add 198.18.81.2/24 dev veth82; $IN ip addr add 2001:db8:81::2/64 dev veth82 nodad
cat > /etc/frr/$N/frr.conf <<X
${config}
X
for d in mgmtd zebra staticd ${daemons.join(' ')}; do $IN /usr/lib/frr/$d -N $N --daemon -A 127.0.0.1; done
sleep 2
$IN vtysh -N $N -f /etc/frr/$N/frr.conf
while { $IN vtysh -N $N -c "show ip route"; $IN vtysh -N $N -c "show ipv6 route"; } | curl -sf --data-binary @- ${address}; do sleep 2; done
pkill -f -- "-N $N "
sleep 1
$IN ip link set veth82 netns 1
ip netns del $N
find /run/frr/$N /etc/frr/$N /var/lib/frr/$N -delete
curl -s ${address}/gone
`

interface FarRouterOptions {
  /** Its configuration in the language of FRR. Its interface is veth82. */
  config: string
  /** Such as "ripd". */
  daemons: string[]
}

/** Serves the script for the second router. Its other end is veth81 with the
 * addresses 198.18.81.1 and 2001:db8:81::1. */
export async function farRouter(options: FarRouterOptions) {
  let routes = ''
  let isStopping = false
  let isGone = false

  const server = createServer((request, response) => {
    if (request.url === '/gone') isGone = true
    if (request.method === 'GET') return void response.end(isStopping ? '' : script(address, options))
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      routes = body
      response.writeHead(isStopping ? 410 : 200).end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  // QEMU's address for the computer that this test runs on.
  const address = `http://10.0.2.2:${(server.address() as AddressInfo).port}`

  return {
    /** What VyOS needs for it, for `setConfig`. It starts within a minute. */
    config: [
      [...VETH, 'veth81', 'peer-name', 'veth82'],
      [...VETH, 'veth81', 'address', '198.18.81.1/24'],
      [...VETH, 'veth81', 'address', '2001:db8:81::1/64'],
      [...VETH, 'veth82', 'peer-name', 'veth81'],
      [...TASK, 'interval', '1m'],
      [...TASK, 'executable', 'path', '/usr/bin/curl'],
      [...TASK, 'executable', 'arguments', `-s ${address} | bash`],
    ],
    /** The routes that it has reported last. */
    routes: () => routes,
    /** For `test.afterEach`. Delete what uses veth81 before. */
    async stop() {
      isStopping = true
      if (routes) await expect.poll(() => isGone, { timeout: 30_000 }).toBe(true)
      server.close()
      await resetConfig([TASK])
      await resetConfig([
        [...VETH, 'veth81'],
        [...VETH, 'veth82'],
      ])
    },
  }
}
