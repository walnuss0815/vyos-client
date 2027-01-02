import { Alert, SimpleGrid, Stack, Text } from '@mantine/core'
import type { ReactNode } from 'react'
import { useIsSince } from '../../hooks/useIsSince'
import { useWebproxyLists } from '../../hooks/useWebproxyLists'
import { domainError, quotesError } from '../../lib/fieldChecks'
import { fieldOf, type FormState } from '../../lib/formFields'
import { blockedUrlError, type FilterLists } from '../../lib/serviceWebproxyFilterForm'
import Fieldset from '../Fieldset'
import ListField from '../ListField'
import SelectField from '../SelectField'

interface UrlFilterFieldsProps extends Pick<FormState<FilterLists>, 'values'> {
  // A method, so that the `update` of a form with more fields fits.
  update<K extends keyof FilterLists>(key: K, value: FilterLists[K]): void
  /** Shown above the categories. */
  lists?: ReactNode
}

/** What is blocked and allowed, for everyone or in a rule. */
export default function UrlFilterFields({ values, update, lists }: UrlFilterFieldsProps) {
  const field = fieldOf<FilterLists>({ values, update })
  const { data } = useWebproxyLists()
  const worksAlone = useIsSince(2026, 11)
  const { blockedCategories, allowedCategories, defaultAction } = values
  const missing = data
    ? [...blockedCategories, ...allowedCategories].filter((category) => !data.categories.includes(category))
    : []

  return (
    <>
      <Fieldset legend="Own lists">
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
          <ListField
            label="Blocked domains"
            placeholder="example.com"
            {...field('blockedDomains')}
            check={domainError}
            hint="With everything below: example.com also blocks www.example.com."
          />
          <ListField
            label="Allowed domains"
            placeholder="good.example.com"
            {...field('allowedDomains')}
            check={domainError}
            hint="Exceptions from everything that is blocked here."
          />
          <ListField
            label="Blocked addresses of pages"
            placeholder="example.com/games"
            {...field('blockedUrls')}
            check={blockedUrlError}
            hint={`Only works for unencrypted websites.${worksAlone ? '' : ' This version of VyOS has a bug: in a rule, enter a blocked domain too, or the whole filter stops working.'}`}
          />
          <ListField
            label="Allowed addresses of pages"
            placeholder="example.com/games/chess"
            {...field('allowedUrls')}
            check={blockedUrlError}
            hint="Only works for unencrypted websites."
          />
          <ListField
            label="Blocked words"
            placeholder="casino"
            {...field('blockedWords')}
            check={quotesError}
            hint="Anywhere in the address, also as regular expressions. Of encrypted websites, only the name counts."
          />
          <SelectField
            label="Everything else"
            options={['allow', 'block']}
            labels={{ allow: 'allowed', block: 'blocked' }}
            empty="Default (allowed)"
            {...field('defaultAction')}
          />
        </SimpleGrid>
      </Fieldset>
      <Fieldset
        legend="Categories"
        help="The lists come from the university of Toulouse over an unencrypted connection and need about 1 GB of disk space. VyOS doesn't download them on its own."
      >
        <Stack gap="xs">
          {lists}
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="xs">
            <ListField
              label="Blocked categories"
              placeholder="malware"
              suggestions={data?.categories}
              {...field('blockedCategories')}
              check={quotesError}
              hint="Some names are French: publicite is advertising, drogue drugs."
            />
            <ListField
              label="Allowed categories"
              placeholder="none"
              suggestions={data?.categories}
              {...field('allowedCategories')}
              check={quotesError}
              hint="Only useful if everything else is blocked. For exceptions from blocked categories, use allowed domains."
            />
          </SimpleGrid>
          {missing.length > 0 && (
            <Alert color="yellow" py="xs">
              Not on the router: {missing.join(', ')}. The filter skips {missing.length > 1 ? 'them' : 'it'}. After a
              download, a category works once you change something here and commit it.
            </Alert>
          )}
          {defaultAction !== 'block' && allowedCategories.length > 0 && (
            <Text size="xs" c="dimmed">
              Allowed categories are no exceptions from blocked ones. For that, use allowed domains.
            </Text>
          )}
        </Stack>
      </Fieldset>
    </>
  )
}
