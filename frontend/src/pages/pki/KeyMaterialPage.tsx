import KeyMaterialSection from '../../components/pki/KeyMaterialSection'
import LoadError from '../../components/LoadError'
import { usePKIConfig } from '../../hooks/usePKIConfig'

export default function KeyMaterialPage() {
  const { keyPairs, dhParams, isLoading, isError } = usePKIConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load PKI configuration.</LoadError>

  return <KeyMaterialSection keyPairs={keyPairs} dhParams={dhParams} isLoading={isLoading} />
}
