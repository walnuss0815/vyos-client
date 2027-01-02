import { child } from '../lib/configTree'
import { parseSnmpUsers, snmpUserPath } from '../lib/serviceSnmpForm'
import { useServiceConfig } from './useServiceConfig'

/** The users of SNMP version 3, with what the queue does to them. */
export function useSnmpUsers() {
  const { rows } = useServiceConfig()
  return rows(
    (service) => parseSnmpUsers(child(service, 'snmp')),
    (row) => snmpUserPath(row.name),
  )
}
