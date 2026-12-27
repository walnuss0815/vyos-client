import AreaLayout from '../../components/AreaLayout'

const tabs = [
  { to: '/pki/cas', label: 'Certificate Authorities' },
  { to: '/pki/certificates', label: 'Certificates' },
  { to: '/pki/key-material', label: 'Key Material' },
  { to: '/pki/defaults', label: 'Defaults' },
]

export default function PKILayout() {
  return (
    <AreaLayout
      title="Public Key Infrastructure (PKI)"
      help="Stores certificates and keys that you already have. It does not generate new ones."
      tabs={tabs}
    />
  )
}
