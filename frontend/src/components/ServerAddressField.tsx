import SuggestField, { type SuggestFieldProps } from './SuggestField'

/** Where a VPN client reaches this router. */
export default function ServerAddressField(props: Omit<SuggestFieldProps, 'label' | 'hint'>) {
  return (
    <SuggestField
      label="Address of this router"
      required
      placeholder="vpn.example.com"
      hint="How the client reaches this router from the internet: a host name or the public address."
      {...props}
    />
  )
}
