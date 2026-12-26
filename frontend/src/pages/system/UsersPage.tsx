import UserList from '../../components/system/UserList'
import LoadError from '../../components/LoadError'
import { useSystemConfig } from '../../hooks/useSystemConfig'

export default function UsersPage() {
  const { users, isLoading, isError } = useSystemConfig()

  if (isLoading) return <p className="text-sm text-slate-400">Loading…</p>
  if (isError) return <LoadError>Failed to load system configuration.</LoadError>

  return <UserList users={users} isLoading={isLoading} />
}
