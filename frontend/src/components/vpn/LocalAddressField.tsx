import { useInterfaces } from '../../hooks/useInterfaces'
import { localAddressError } from '../../lib/vpnFields'
import SuggestField, { type SuggestFieldProps } from '../SuggestField'

interface LocalAddressFieldProps extends Pick<SuggestFieldProps, 'value' | 'onChange'> {
  submitted: boolean
  /** Whether a DHCP interface is set in the Config Tree, which replaces it. */
  hasDhcpInterface: boolean
}

/** The address of the router that a tunnel ends at. */
export default function LocalAddressField({ submitted, hasDhcpInterface, ...props }: LocalAddressFieldProps) {
  const addresses = (useInterfaces().data ?? [])
    .flatMap((iface) => iface.addresses)
    .filter(({ scope }) => scope === 'global')
    .map(({ address }) => address)

  return (
    <SuggestField
      label="Local address"
      required={!hasDhcpInterface}
      placeholder={hasDhcpInterface ? 'from DHCP' : '192.0.2.1'}
      suggestions={['any', ...new Set(addresses)]}
      {...props}
      error={
        (submitted && !hasDhcpInterface && !props.value.trim() && 'Enter an address of the router, or any.') ||
        localAddressError(props.value)
      }
      hint={
        hasDhcpInterface
          ? 'A DHCP interface is set in the Config Tree instead.'
          : 'The address of this router that the other side connects to. With any, every address works.'
      }
    />
  )
}
