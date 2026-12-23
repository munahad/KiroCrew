/**
 * Edit layout, option 5: quiet (design exploration, checkpoint 87).
 *
 * Option 4's editing (option 1 on the window, with the bottom toolbar), with a
 * look close to the normal window:
 *
 * - No dashed area outlines, no grid, no boxed items: quietEdit.css drops
 *   them while `html[data-edit-quiet]` is set. An area shows its outline only
 *   while an item is dragged (`data-edit-dragging`), so a drop still has a
 *   target to aim at.
 * - Each item shows its handle (the ‹ › and ⋯ controls option 1 already
 *   draws) only on hover or keyboard focus. Keyboard moves, Delete, the ⋯
 *   menu's Remove and the toolbar's Remove all stay (WCAG 2.1.1, 2.5.7).
 * - The page stays itself, blurred, with a small lock in its corner. The
 *   lock is an image named "Page locked while you edit the layout"; the page
 *   stays `inert` (App.tsx), so focus and screen readers skip it. With the
 *   system's Reduce transparency on (`prefers-reduced-transparency`), the
 *   page is faded instead of blurred.
 */
import { useEffect } from 'react'
import { Lock } from 'lucide-react'

import { i18nT } from '../../i18n/t'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useEditOption } from '../../lib/editOption'
import { useChromeDrag, useLayoutEditing } from '../../lib/shellLayout'
import { useNativeDragging } from './layoutZones'
import './quietEdit.css'

/** True while option 5 edits on desktop. */
export function useQuietEditing(): boolean {
  const editing = useLayoutEditing()
  const option = useEditOption()
  const phone = useIsMobile()
  return editing && option === 'quiet' && !phone
}

/** The marks on <html> the quiet look keys on, and the page's lock. Place
 *  inside the desktop shell grid, beside the page. */
export function QuietEditLayer() {
  const on = useQuietEditing()
  const drag = useChromeDrag()
  const native = useNativeDragging()
  const dragging = native || drag.id !== null
  useEffect(() => {
    const html = document.documentElement
    if (!on) return
    html.setAttribute('data-edit-quiet', '')
    return () => html.removeAttribute('data-edit-quiet')
  }, [on])
  useEffect(() => {
    const html = document.documentElement
    if (!on || !dragging) return
    html.setAttribute('data-edit-dragging', '')
    return () => html.removeAttribute('data-edit-dragging')
  }, [on, dragging])
  if (!on) return null
  const name = i18nT('nav.layout_quiet_page_locked')
  return (
    <div style={{ gridArea: 'content', zIndex: 65, pointerEvents: 'none' }} className="relative">
      <span
        role="img"
        aria-label={name}
        title={name}
        data-testid="layout-quiet-lock"
        className="pointer-events-auto absolute right-4 top-4 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-bg-elevated text-muted shadow-md"
      >
        <Lock size={14} aria-hidden="true" />
      </span>
    </div>
  )
}
