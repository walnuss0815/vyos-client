import { Anchor, VisuallyHidden } from '@mantine/core'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useHints } from '../hooks/useHints'
import Banner, { BannerItem } from './Banner'

/** What is wrong on the router, above every page, with links to where it is
 * shown. Without problems, it doesn't claim that everything is fine. */
export default function NeedsAttention() {
  const { hints } = useHints()
  const [expanded, setExpanded] = useState(false)

  // Screen readers hear only what is new, not the list after each refresh.
  const texts = hints.map(({ text }) => text)
  const [known, setKnown] = useState(texts)
  const [news, setNews] = useState('')
  if (texts.join('\n') !== known.join('\n')) {
    setKnown(texts)
    const added = texts.filter((text) => !known.includes(text))
    if (added.length > 0) setNews(`Needs attention: ${added.join(', ')}`)
  }

  return (
    <>
      <VisuallyHidden role="status">{news}</VisuallyHidden>
      {hints.length > 0 && (
        <Banner
          color="red"
          title={hints.length === 1 ? '1 problem needs attention' : `${hints.length} problems need attention`}
          expanded={expanded}
          onToggle={() => setExpanded(!expanded)}
        >
          {hints.map(({ text, to, severity }) => (
            <BannerItem key={text} severity={severity}>
              {/* Closes the list, which covers much of the page on a phone. */}
              <Anchor component={Link} to={to} inherit onClick={() => setExpanded(false)}>
                {text}
              </Anchor>
            </BannerItem>
          ))}
        </Banner>
      )}
    </>
  )
}
