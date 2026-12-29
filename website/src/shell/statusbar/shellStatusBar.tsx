import { useLayoutEffect, useRef, useState } from 'react'

import { useBarEdges, useLayoutEditing } from '../../lib/shellLayout'
import { BarMoveGrip, isSideEdge, useBarMoveOn } from '../layout/barMove'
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
  const barEdges = useBarEdges()
  const edge = barEdges.bottom
  // Checkpoint 110: the icon line-up with the sidebar's column only makes
  // sense with the sidebar standing on the left above this bar. Anywhere else
  // (the sidebar beside it in the bottom row, say) the line-up pushed the
  // bar's items out past its half.
  const alignToSidebar = barEdges.sidebar === 'left' && edge === 'bottom'
  const side = isSideEdge(edge)
  const moveOn = useBarMoveOn()
  // Note 136: the first item's icon sits on the sidebar's icon column: the
  // bar's left padding is measured from the sidebar's first row icon.
  const ref = useRef<HTMLDivElement>(null)
  const [padLeft, setPadLeft] = useState(8)
  const padRef = useRef(8)
  const alignRef = useRef(true)
  alignRef.current = alignToSidebar
  useLayoutEffect(() => {
    const measure = () => {
      // Note 144: the target is a page row's icon (a nav row), not the first
      // svg in the column, which can be a widget's (the logo, Back/Forward)
      // and sat 16px left of the icon column with the sidebar expanded.
      const col = document.querySelector('[data-sidebar-column]')
      const icon = (col?.querySelector('[data-column-row] .nav-item svg') ?? col?.querySelector('[data-column-row] svg'))?.getBoundingClientRect()
      // The bar's own first icon, measured, so its item's width and the
      // group padding need no guess.
      const own = ref.current?.querySelector('[data-bar-group="left"] [data-bar-item] svg')?.getBoundingClientRect()
      if (!alignRef.current) { if (padRef.current !== 8) { padRef.current = 8; setPadLeft(8) } return }
      if (!icon || icon.width === 0 || !own || own.width === 0) return
      const next = Math.max(4, Math.round(padRef.current + (icon.left + icon.width / 2) - (own.left + own.width / 2)))
      if (next !== padRef.current) { padRef.current = next; setPadLeft(next) }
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
      data-move-bar="bottom"
      data-edge={edge}
      aria-label={zoneLabel('bottom')}
      className="relative flex items-center pr-2 text-muted"
      // Checkpoint 99: on a side edge the bar stands up (editAlignment.css).
      style={side ? { gridArea: 'status' } : { gridArea: 'status', height: editing ? STATUS_BAR_EDIT_HEIGHT : STATUS_BAR_HEIGHT, paddingLeft: moveOn ? 8 : padLeft }}
    >
      <BarMoveGrip bar="bottom" />
      <BarGrid zone="bottom" shell={shell} />
    </div>
  )
}
