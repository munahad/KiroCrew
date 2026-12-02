import { useLayoutEffect, useRef, useState } from 'react'

import { useLayoutEditing } from '../../lib/shellLayout'
import { zoneLabel } from '../layout/barItems'
import { BarGrid } from '../layout/barGridView'
import type { AppShell } from '../appShell'

/** Grid row height of the status bar, in px. App.tsx sizes the shell's last track with it. */
// Note 136: the top bar's height, edit mode or not.
export const STATUS_BAR_HEIGHT = 42
/** Its height while editing the layout: the top bar's, so the drop zones match. */
export const STATUS_BAR_EDIT_HEIGHT = 42

/**
 * Desktop bottom bar (design exploration). It ships EMPTY and is drawn only
 * when the user has placed something in it, or while "Edit layout" is on (as
 * a drop target). What it holds is the user's choice, each item in the cells
 * it was dropped on (lib/barGrid.ts). Not rendered on the phone or in focus mode.
 */
export function ShellStatusBar({ shell }: { shell: AppShell }) {
  // While editing, the bar is as tall as the top bar (42px), so all three
  // places you can drop into read as equals rather than the bottom one as a
  // thin strip.
  const editing = useLayoutEditing()
  // Note 136: the first item's icon sits on the sidebar's icon column: the
  // bar's left padding is measured from the sidebar's first row icon.
  const ref = useRef<HTMLDivElement>(null)
  const [padLeft, setPadLeft] = useState(8)
  useLayoutEffect(() => {
    const measure = () => {
      const bar = ref.current?.getBoundingClientRect()
      const icon = document.querySelector('[data-sidebar-column] [data-column-row] svg')?.getBoundingClientRect()
      if (!bar || !icon || icon.width === 0) return
      // An icon-only item is 30px wide (px-2 around a 14px icon); edit mode adds the group's 4px padding.
      const next = Math.max(4, Math.round(icon.left + icon.width / 2 - bar.left - 15 - (editing ? 4 : 0)))
      setPadLeft(p => (p === next ? p : next))
    }
    measure()
    // shortcut: a light poll follows the sidebar collapsing or resizing; cheap for one rect read.
    const t = window.setInterval(measure, 500)
    window.addEventListener('resize', measure)
    return () => { window.clearInterval(t); window.removeEventListener('resize', measure) }
  }, [editing])
  return (
    <div
      ref={ref}
      role="toolbar"
      data-shell-bottom-bar=""
      aria-label={zoneLabel('bottom')}
      className="flex items-center pr-2 text-muted border-t border-border"
      style={{ gridArea: 'status', height: editing ? STATUS_BAR_EDIT_HEIGHT : STATUS_BAR_HEIGHT, paddingLeft: padLeft }}
    >
      <BarGrid zone="bottom" shell={shell} />
    </div>
  )
}
