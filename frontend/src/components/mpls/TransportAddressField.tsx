import { useOwnAddresses } from '../../hooks/useOwnAddresses'
import SuggestField, { type SuggestFieldProps } from '../SuggestField'

interface TransportAddressFieldProps extends Omit<SuggestFieldProps, 'suggestions'> {
  family?: 'ipv4' | 'ipv6'
}

/** The address of this router to which the neighbors connect. */
export default function TransportAddressField({ family, value, ...props }: TransportAddressFieldProps) {
  const own = useOwnAddresses().filter((address) => !family || address.includes(':') === (family === 'ipv6'))
  const address = value.trim().toLowerCase()
  const isForeign = !props.error && address && own.length > 0 && !own.includes(address)

  return (
    <SuggestField
      placeholder={family === 'ipv6' ? '2001:db8::1' : '10.255.0.1'}
      suggestions={own}
      value={value}
      description={isForeign && "The router doesn't have this address yet. LDP can't connect without it."}
      inputWrapperOrder={['label', 'input', 'description', 'error']}
      hint="The neighbors connect to it, so OSPF or IS-IS has to announce it. Best is the address of a dummy or loopback interface, which is always up."
      {...props}
    />
  )
}
