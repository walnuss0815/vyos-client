import CAList from '../../components/pki/CAList'
import LoadError from '../../components/LoadError'
import { usePKIConfig } from '../../hooks/usePKIConfig'

export default function CAsPage() {
  const { cas, isLoading, isError } = usePKIConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load PKI configuration.</LoadError>

  return <CAList cas={cas} isLoading={isLoading} />
}
