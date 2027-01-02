import { Group, Modal, Text, TextInput, VisuallyHidden } from '@mantine/core'
import { useMediaQuery } from '@mantine/hooks'
import IconSearch from '@tabler/icons-react/icons/IconSearch'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePageExists } from '../../hooks/usePageExists'
import { useReturnFocus } from '../../hooks/useReturnFocus'
import { useRouterOptions } from '../../hooks/useRouterOptions'
import { noExtensionInputProps } from '../../lib/inputProtection'
import { search, searchIndex, type SearchFact, type SearchResult } from '../../lib/search'
import { searchEntries } from '../../lib/searchEntries'
import { searchPages } from '../../lib/searchPages'
import { getConfigTree } from '../../lib/vyosApi'
import { usePendingChangesStore } from '../../store/pendingChanges'
import LoadError from '../LoadError'

/** Finds pages, and entries of the configuration on the router. The query
 * stays in the browser. Open for as long as it is rendered. */
export default function SearchDialog({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState(0)
  const navigate = useNavigate()
  const isPhone = useMediaQuery('(max-width: 40em)')
  const hasQueue = usePendingChangesStore((s) => s.changes.length > 0)
  const id = useId()
  const activeOption = useRef<HTMLDivElement>(null)
  useReturnFocus()

  const { data, isError } = useQuery({ queryKey: ['config-tree'], queryFn: () => getConfigTree() })
  const exists = usePageExists()
  const { has, isCurrent } = useRouterOptions()
  const pageIndex = useMemo(() => {
    const pages = searchPages.filter(({ to }) => exists(to))
    const isKnown = ({ option }: SearchFact) => !option || (isCurrent && has(option))
    return searchIndex(pages.map((page) => ({ ...page, facts: page.facts.filter(isKnown) })))
  }, [exists, has, isCurrent])
  const entryIndex = useMemo(() => searchIndex(searchEntries(data?.data, exists)), [data, exists])
  const groups = useMemo(() => [...search(pageIndex, query), ...search(entryIndex, query)], [pageIndex, entryIndex, query])
  const results = groups.flatMap((group) => group.results)

  const total = groups.reduce((sum, group) => sum + group.results.length + group.more, 0)
  const active = Math.min(chosen, results.length - 1)

  const isLoading = !data && !isError
  const hasQuery = query.trim() !== ''
  const optionId = (index: number) => `${id}-option-${index}`

  // In braces: React would call what it returns, a promise in newer browsers, to clean up.
  useEffect(() => {
    activeOption.current?.scrollIntoView({ block: 'nearest' })
  }, [active, groups])

  function open({ to }: SearchResult) {
    onClose()
    // LeaveQuestion asks first if there is input that isn't queued.
    void navigate(to)
  }

  function onKeyDown(e: KeyboardEvent) {
    // Enter also confirms the text of an input method editor.
    if (e.nativeEvent.isComposing || results.length === 0) return
    if (e.key === 'ArrowDown') setChosen((active + 1) % results.length)
    else if (e.key === 'ArrowUp') setChosen((active - 1 + results.length) % results.length)
    else if (e.key === 'Enter') open(results[active])
    else return
    e.preventDefault()
  }

  return (
    <Modal
      opened
      onClose={onClose}
      title="Search"
      size={600}
      fullScreen={isPhone}
      transitionProps={{ duration: 0 }}
      closeButtonProps={{ 'aria-label': 'Close' }}
      // Only the results scroll.
      classNames={{ content: 'flex flex-col', header: 'shrink-0', body: 'flex min-h-0 flex-col' }}
      styles={{ title: { fontWeight: 600 }, body: { fontSize: 'var(--mantine-font-size-sm)' } }}
    >
      <TextInput
        {...noExtensionInputProps}
        data-autofocus
        size="sm"
        aria-label="Search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={results.length > 0}
        aria-controls={results.length > 0 ? `${id}-list` : undefined}
        aria-activedescendant={results.length > 0 ? optionId(active) : undefined}
        placeholder="Page, name, address or description"
        leftSection={<IconSearch aria-hidden size={16} stroke={1.75} />}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setChosen(0)
        }}
        onKeyDown={onKeyDown}
      />

      {isError && (
        <div className="mt-3 -mb-4">
          <LoadError>
            {data ? 'Failed to refresh the configuration.' : 'Failed to load the configuration, so only pages can be found.'}
          </LoadError>
        </div>
      )}

      {results.length > 0 && (
        <div id={`${id}-list`} role="listbox" aria-label="Results" className="mt-2 min-h-0 overflow-y-auto">
          {groups.map((group, g) => {
            const first = groups.slice(0, g).reduce((sum, { results }) => sum + results.length, 0)
            return (
              <div key={group.label} role="group" aria-labelledby={`${id}-group-${g}`}>
                <Group id={`${id}-group-${g}`} justify="space-between" px="xs" pt="xs" pb={2} c="dimmed" fz="xs">
                  <Text inherit fw={500}>
                    {group.label}
                  </Text>
                  {group.more > 0 && <div>{group.more.toLocaleString()} more</div>}
                </Group>
                {group.results.map((result, i) => {
                  const index = first + i
                  const isActive = index === active
                  return (
                    <div
                      key={index}
                      id={optionId(index)}
                      ref={isActive ? activeOption : undefined}
                      role="option"
                      aria-selected={isActive}
                      // Keeps the focus in the field.
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseMove={() => setChosen(index)}
                      onClick={() => open(result)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1.5 wrap-anywhere ${isActive ? 'bg-accent-600/15' : ''}`}
                    >
                      {result.title}
                      {result.details.length > 0 && (
                        <Text size="xs" c="dimmed" lineClamp={2}>
                          {result.details.join(' · ')}
                        </Text>
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}

      {hasQuery && (
        <Text size="xs" c="dimmed" mt="sm" className="shrink-0">
          <span role="status">
            {isLoading && 'Loading the configuration…'}
            {results.length > 0 ? (
              <VisuallyHidden>
                {total} {total === 1 ? 'result' : 'results'}
              </VisuallyHidden>
            ) : (
              !isLoading && `${data ? 'Nothing' : 'No page'} found for "${query.trim()}".`
            )}
          </span>
          {hasQueue && ' Queued changes are not included.'}
        </Text>
      )}
    </Modal>
  )
}
