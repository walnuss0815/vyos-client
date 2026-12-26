import CertificateList from '../../components/pki/CertificateList'
import LoadError from '../../components/LoadError'
import { usePKIConfig } from '../../hooks/usePKIConfig'

export default function CertificatesPage() {
  const { certificates, isLoading, isError } = usePKIConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load PKI configuration.</LoadError>

  return <CertificateList certificates={certificates} isLoading={isLoading} />
}
