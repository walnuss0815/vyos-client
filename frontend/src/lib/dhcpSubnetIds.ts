// VyOS stores leases by the ID of their subnet, which has to be unique in all
// networks of a DHCP server.

interface SubnetWithId {
  /** The subnet itself, such as 2001:db8::/64. */
  name: string
  subnetId: string
}

export function nextSubnetId(subnets: SubnetWithId[]): string {
  return String(Math.max(0, ...subnets.map(({ subnetId }) => Number(subnetId))) + 1)
}

/** `others` are the other subnets of all networks. */
export function subnetIdError(input: string, others: SubnetWithId[]): string | undefined {
  const id = input.trim()
  if (!/^[1-9]\d*$/.test(id) || Number(id) > 4294967294) return 'Enter a number from 1 to 4294967294.'
  const other = others.find(({ subnetId }) => subnetId === id)
  if (other) return `Already used by ${other.name}.`
}
