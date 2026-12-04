/**
 * Round 2, checkpoint 80 (notes 170-184): "Show N more" in a sidebar section.
 * Only the Apps section and the starred Bots list fold (note 170). A section
 * shows its first `limit` rows and folds the rest, but only when two or more
 * would be hidden (note 171): one "Show 1 more" row would take the room of the
 * row it hides. The open item stays shown past the fold (note 173), and the
 * unfolded state is remembered per section, on this device (note 174).
 */
import type { CSSProperties } from 'react'

import { i18nT } from '../../i18n/t'
import { SYNC_EVENT, usePersistedBool } from '../../hooks/usePersistedBool'
import { safeSetItem } from '../../utils/safeStorage'

/** Crew today's Apps fold (shortcut: Crew's own number, not from research). */
export const APPS_FOLD_LIMIT = 6
/** A section folds only when at least this many rows would be hidden. */
export const FOLD_MIN_HIDDEN = 2
/** Crew today's key for the Apps list's unfolded state. */
const APPS_EXPANDED_KEY = 'mc-apps-expanded'

/** Whether a list of `count` rows can fold behind its first `limit`. */
export const canFold = (count: number, limit: number) => count >= limit + FOLD_MIN_HIDDEN

/** The rows a folded section hides: past the first `limit`, except the open one. */
export function foldedRows(rows: readonly string[], limit: number, expanded: boolean, isActive: (id: string) => boolean = () => false): string[] {
  if (expanded || !canFold(rows.length, limit)) return []
  return rows.slice(limit).filter(id => !isActive(id))
}

/** The Apps section's unfolded state, shared by every mounted sidebar. */
export function useAppsExpanded() {
  return usePersistedBool(APPS_EXPANDED_KEY, false)
}

/** Unfold (or fold) the Apps section from outside a component: a keyboard
 *  move or an add that lands past the fold (note 180). */
export function setAppsExpanded(value: boolean): void {
  safeSetItem(APPS_EXPANDED_KEY, value ? '1' : '0')
  window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { key: APPS_EXPANDED_KEY, value } }))
}

/** Note 179: Edit layout draws every row; this thin neutral grey line marks
 *  where the fold falls. Not draggable, never purple. */
export function FoldLine({ className = '', style, compact = false }: { className?: string; style?: CSSProperties; compact?: boolean }) {
  return (
    <div aria-hidden="true" data-testid="section-fold-line" className={`pointer-events-none flex items-center gap-1.5 ${className}`} style={style}>
      <span className="h-0 flex-1 border-t border-dashed border-text/30" />
      {/* The collapsed sidebar is one icon wide: the line alone. */}
      {!compact && <span className="shrink-0 whitespace-nowrap text-[10px] text-muted">{i18nT('nav.fold_line')}</span>}
      {!compact && <span className="h-0 w-2 shrink-0 border-t border-dashed border-text/30" />}
    </div>
  )
}
