import { useDhcpInterfaces } from '../../hooks/useDhcpInterfaces'
import { useInterfaces } from '../../hooks/useInterfaces'
import type { PartialForm } from '../../lib/formFields'
import { localAddressError } from '../../lib/vpnFields'
import SuggestField from '../SuggestField'

interface LocalAddressValues {
  localAddress: string
  dhcpInterface: string
}

interface LocalAddressFieldProps {
  form: PartialForm<LocalAddressValues>
  /** Whether VyOS rejects both together. */
  onlyOne?: boolean
}

/** The address of the router that a tunnel ends at: a fixed one, or that which
 * an interface gets with DHCP. */
export default function LocalAddressField({ form, onlyOne }: LocalAddressFieldProps) {
  const dhcpInterfaces = useDhcpInterfaces()
  const addresses = (useInterfaces().data ?? [])
    .flatMap((iface) => iface.addresses)
    .filter(({ scope }) => scope === 'global')
    .map(({ address }) => address)
  const field = (key: keyof LocalAddressValues) => ({
    value: form.values[key],
    onChange: (value: string) => form.update(key, value),
  })
  const [address, dhcpInterface] = [form.values.localAddress.trim(), form.values.dhcpInterface.trim()]

  function dhcpError() {
    if (!dhcpInterface) return
    if (onlyOne && address) return 'With a VTI interface, enter an address or an interface, not both.'
    if (dhcpInterfaces && !dhcpInterfaces.includes(dhcpInterface)) {
      return `${dhcpInterface} doesn't get its address with DHCP.`
    }
  }

  return (
    <>
      <SuggestField
        label="Local address"
        required={!dhcpInterface}
        placeholder={dhcpInterface ? 'from DHCP' : '192.0.2.1'}
        suggestions={['any', ...new Set(addresses)]}
        {...field('localAddress')}
        error={
          (form.submitted && !dhcpInterface && !address && 'Enter an address of the router, or any.') ||
          localAddressError(address)
        }
        hint="The address of this router that the other side connects to. With any, every address works."
      />
      <SuggestField
        label="Or the address from DHCP on"
        placeholder="none"
        suggestions={dhcpInterfaces ?? []}
        {...field('dhcpInterface')}
        error={dhcpError()}
        hint="An interface whose address can change. If there is a local address too, that one is used."
      />
    </>
  )
}
