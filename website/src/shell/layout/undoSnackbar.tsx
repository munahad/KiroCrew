/**
 * Checkpoint 71 (notes 104-106): one Undo message for the whole window, in
 * one place, Material snackbar style. Every light edit (sidebar add, move,
 * removal), every Sessions list move and option 1's Undo show here.
 *
 * - One at a time: a new message replaces the old one (whose owner is told
 *   it is gone, so its own Undo state clears too).
 * - It hides after 8 seconds unless the pointer is on it or focus is in it,
 *   read when the time is up, so a pause can never get stuck (note 105).
 * - Bottom-left of the main area, just right of the sidebar. It lifts just
 *   enough to clear whatever would sit under it there: the chat composer and
 *   its mode pills, Edit layout's bar, and on a phone the drawer's foot.
 * - A contrasting surface (dark in light mode, light in dark mode) with a
 *   soft shadow.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { OverlayPortal } from '../../components/overlayRoot'
import { i18nT } from '../../i18n/t'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useLayoutEditing } from '../../lib/shellLayout'

export interface UndoEntry {
  text: string
  /** Checkpoint 121: none for a plain notice (no Undo button). */
  undo?: () => void
  /** Called once when the message goes for any reason other than Undo. */
  onGone?: () => void
}
type Shown = UndoEntry & { id: number }

const EVENT = 'mc:undo-snackbar'
const SHOW_MS = 8_000
let current: Shown | null = null
let nextId = 1
const emit = () => window.dispatchEvent(new Event(EVENT))

/** Show `entry`, replacing any message on screen. Returns its id. */
export function showUndo(entry: UndoEntry): number {
  const prev = current
  current = { ...entry, id: nextId++ }
  prev?.onGone?.()
  emit()
  return current.id
}
/** Hide the message (only message `id`, when given). */
export function hideUndo(id?: number): void {
  if (!current || (id !== undefined && current.id !== id)) return
  const c = current
  current = null
  c.onGone?.()
  emit()
}
export const readUndoId = () => current?.id ?? null

export function useUndoSnackbar(): Shown | null {
  const [c, setC] = useState(current)
  useEffect(() => {
    const sync = () => setC(current)
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [])
  return c
}

/** What the message must sit above, where it overlaps the message's span. */
const OBSTACLES = [
  '[data-testid="composer-dock"]',
  '[data-testid="input-wrapper"]',
  '[data-testid="composer-memory-chip"]',
  '[data-testid="composer-question-card"]',
  '[data-edit-layout-bar]',
  // Note 160: the "Icon and label | Icon only" switch after a Move to a bar.
  '[data-testid="bar-style-chooser"]',
  '[data-you-row]',
].join(', ')

/** The message's spot: `left` and `bottom` in px. `span` is how wide it is. */
export function useSnackbarSpot(on: boolean, el: React.RefObject<HTMLElement | null>): { left: number; bottom: number; right?: number } {
  const phone = useIsMobile()
  const [spot, setSpot] = useState<{ left: number; bottom: number; right?: number }>({ left: 16, bottom: 24 })
  useLayoutEffect(() => {
    if (!on) return
    const measure = () => {
      // Checkpoint 72 (notes 120, 124): one spot on every page and mode:
      // inside the page area (<main>), bottom-left, 16px in from its left and
      // bottom edges. So never over the sidebar, the bottom bar or its drop
      // area. On a chat page the Sessions list is inside <main>, so the spot
      // starts right of it (never over its footer), and lifts above the
      // composer below.
      const main = phone ? null : document.getElementById('main-content')?.getBoundingClientRect()
      let left: number
      let bottom: number
      if (main && main.width > 0 && main.height > 0) {
        left = main.left + 16
        const list = document.querySelector('[data-ui-location="sessions.list"]')?.getBoundingClientRect()
        if (list && list.width > 0 && list.left <= main.left + 8 && list.right + 16 > left && list.right < main.right - 200) left = list.right + 16
        left = Math.round(left)
        bottom = Math.round(window.innerHeight - main.bottom + 16)
      } else {
        const nav = document.querySelector('[data-layout-zone="sidebar"]')?.closest('nav')?.getBoundingClientRect()
        const sideRight = !phone && nav && nav.width > 0 && nav.left < 40 ? nav.right : 0
        left = Math.round(sideRight + 16)
        // On a phone, above the bottom bar and the safe area (note 54).
        bottom = phone ? 72 : 24
      }
      // Note 118: on a phone with the drawer open, beside its rail, clear of
      // Account and settings at the rail's foot.
      const rail = phone ? document.querySelector('[data-testid="mobile-nav-rail"]')?.getBoundingClientRect() : undefined
      const phoneLeft = rail && rail.width > 0 && rail.right > 0 && rail.right < window.innerWidth - 120 ? Math.round(rail.right + 8) : 12
      if (phone) left = phoneLeft
      const width = el.current?.getBoundingClientRect().width ?? 320
      const span = phone ? [phoneLeft, window.innerWidth - 12] : [left, left + width]
      for (const o of document.querySelectorAll<HTMLElement>(OBSTACLES)) {
        const r = o.getBoundingClientRect()
        if (r.height <= 0 || r.top >= window.innerHeight || r.right <= span[0] || r.left >= span[1]) continue
        // Edit layout's bar is in the way only when shown; the You row only in the phone's drawer.
        if (o.hasAttribute('data-you-row') && !phone) continue
        bottom = Math.max(bottom, Math.round(window.innerHeight - r.top + 8))
      }
      setSpot(s => (s.left === left && s.bottom === bottom && (s.right !== undefined) === phone ? s : { left, bottom, right: phone ? 12 : undefined }))
    }
    measure()
    window.addEventListener('resize', measure)
    // shortcut: a short poll catches the composer growing or a drawer opening;
    // fine for a message that lives a few seconds.
    const t = window.setInterval(measure, 300)
    return () => { window.removeEventListener('resize', measure); window.clearInterval(t) }
  }, [on, phone, el])
  return spot
}

/** The snackbar's surface, for option 1's own Undo to match. */
export const SNACKBAR_CLS = 'pointer-events-auto flex max-w-[min(420px,calc(100vw-24px))] items-center gap-2 rounded-lg bg-text-strong py-1.5 pl-3.5 pr-1.5 text-[13px] text-bg shadow-[0_6px_20px_rgba(0,0,0,0.22)]'
export const SNACKBAR_ACTION_CLS = 'shrink-0 rounded-md border-none bg-transparent px-2 py-1 text-[13px] font-semibold text-bg hover:bg-bg/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bg/70 cursor-pointer'

/** The fixed spot, for a message drawn by someone else (option 1). */
export function SnackbarSpot({ children, on = true }: { children: ReactNode; on?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const spot = useSnackbarSpot(on, ref)
  return (
    <div ref={ref} className="pointer-events-none fixed z-[90] w-max" style={{ left: spot.left, bottom: spot.bottom, right: spot.right }}>
      {children}
    </div>
  )
}

/** The message. Render once in the shell. */
export function UndoSnackbar() {
  const c = useUndoSnackbar()
  const box = useRef<HTMLDivElement>(null)
  // Edit layout opening or closing ends a message from outside it.
  const editing = useLayoutEditing()
  const first = useRef(true)
  useEffect(() => { if (first.current) { first.current = false; return } hideUndo() }, [editing])
  useEffect(() => {
    if (!c) return
    let t = 0
    const tick = () => {
      const el = box.current
      // Note 105: hover and focus pause it, read now, never latched.
      if (el && (el.matches(':hover') || el.contains(document.activeElement))) { t = window.setTimeout(tick, 1_000); return }
      hideUndo(c.id)
    }
    t = window.setTimeout(tick, SHOW_MS)
    return () => window.clearTimeout(t)
  }, [c])
  return (
    <OverlayPortal>
      <div className="sr-only" role="status" aria-live="polite">{c?.text ?? ''}</div>
      {c && (
        <SnackbarSpot>
          <div ref={box} data-testid="undo-snackbar" className={SNACKBAR_CLS}>
            <span className={`min-w-0 truncate ${c.undo ? '' : 'py-1 pr-2'}`}>{c.text}</span>
            {c.undo && (
              <button
                type="button"
                className={SNACKBAR_ACTION_CLS}
                onClick={() => {
                  const { undo, id } = c
                  if (current?.id === id) current = null
                  emit()
                  undo?.()
                }}
              >
                {i18nT('nav.layout_undo')}
              </button>
            )}
          </div>
        </SnackbarSpot>
      )}
    </OverlayPortal>
  )
}
