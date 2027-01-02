import { Alert, Stack } from '@mantine/core'
import { useGeoipDatabase } from '../../hooks/useGeoipDatabase'
import { useIsSince } from '../../hooks/useIsSince'
import { numberError } from '../../lib/fieldChecks'
import type { MatchFormValues } from '../../lib/firewallTypes'
import CheckField from '../CheckField'
import CountryField from '../CountryField'
import ListField from '../ListField'
import OptionalFieldset from '../OptionalFieldset'

interface GeoipFieldsProps {
  values: MatchFormValues
  /** Whether the router can match AS numbers. */
  hasAsNumbers: boolean
  onChange: (values: Partial<MatchFormValues>) => void
  /** Why it can't be combined with the other conditions, if so. */
  error?: string | false
  /** Whether the rule drops or rejects what it matches. */
  blocks: boolean
  /** Whether the ruleset decides who reaches the router. */
  guardsRouter: boolean
}

/** Countries and AS numbers that a side of a rule matches. */
export default function GeoipFields({ values, hasAsNumbers, onChange, error, blocks, guardsRouter }: GeoipFieldsProps) {
  const { countries, asNumbers, geoipInverse } = values
  const isUsed = countries.length + asNumbers.length > 0
  const { data: database } = useGeoipDatabase(isUsed)
  const downloadsWithCommit = !useIsSince(2026, 2)

  // Without any of them, VyOS ignores the inversion, and the rule matches all
  // addresses.
  const choose = (chosen: Pick<MatchFormValues, 'countries' | 'asNumbers'>) =>
    onChange({ ...chosen, geoipInverse: geoipInverse && chosen.countries.length + chosen.asNumbers.length > 0 })

  return (
    <OptionalFieldset legend="Countries (GeoIP)" empty={!isUsed && !geoipInverse}>
      <Stack gap="xs">
        <CountryField
          label="Countries"
          value={countries}
          onChange={(value) => choose({ countries: value, asNumbers })}
          error={countries.length > 0 && error}
          hint="By name or code. A database on the router knows the addresses of each country, but not without mistakes. Who uses a VPN seems to be elsewhere."
        />
        <ListField
          label="AS numbers"
          placeholder="any"
          hidden={!hasAsNumbers}
          value={asNumbers}
          onChange={(value) => choose({ countries, asNumbers: value })}
          check={(value) => numberError(value, 1, 4294967294)}
          error={asNumbers.length > 0 && (countries.length > 0 ? "Can't be combined with countries." : error)}
          hint="All addresses of a provider or company, such as 13335 for Cloudflare."
        />
        {(isUsed || geoipInverse) && (
          <CheckField
            label="Match everything except these"
            value={geoipInverse}
            onChange={(value) => onChange({ geoipInverse: value })}
          />
        )}
        {geoipInverse && isUsed && (
          <Alert color={blocks && guardsRouter ? 'red' : 'yellow'} py="xs">
            Private addresses, such as 192.168.1.5, belong to no country, so the rule matches them too.
            {blocks && ' Accept your own networks in a rule before this one.'}
            {blocks && guardsRouter && ' Otherwise you can lose access, including this app. Use Safe apply for the commit.'}
          </Alert>
        )}
        {isUsed && database?.present === false && (
          <Alert color="yellow" py="xs">
            The router has no country database, so the rule matches {geoipInverse ? 'all addresses' : 'nothing'}. VyOS
            downloads one{' '}
            {downloadsWithCommit ? 'with the commit.' : 'on Monday at 4:30, or with "update geoip" on the command line.'}
          </Alert>
        )}
      </Stack>
    </OptionalFieldset>
  )
}
