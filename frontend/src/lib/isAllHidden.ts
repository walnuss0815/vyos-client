import { Children, isValidElement, type ReactNode } from 'react'

/** Whether a group has fields, but all of them are `hidden`. It only sees what is
 * in the JSX of the group: a component without `hidden` counts as there, even if
 * it renders nothing. Looks at the elements and not at the page, because the
 * fields of a folded group aren't rendered. */
export function isAllHidden(children: ReactNode): boolean {
  let hidden = false
  function hasVisible(nodes: ReactNode): boolean {
    return Children.toArray(nodes).some((node) => {
      // Texts are no fields.
      if (!isValidElement<{ hidden?: boolean; children?: unknown }>(node)) return false
      if (node.props.hidden) {
        hidden = true
        return false
      }
      const inside = node.props.children
      return inside === undefined || typeof inside === 'function' || hasVisible(inside as ReactNode)
    })
  }
  return !hasVisible(children) && hidden
}
