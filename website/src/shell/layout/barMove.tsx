/**
 * Option 1c (checkpoint 99, Muna): move a whole bar to any window edge.
 *
 * Each bar (top bar, sidebar, bottom bar) starts with a ⠿ grip while 1c
 * edits (docs/move-bar-research.md, section 5):
 *  - The grip is a menu button. Click, Enter or Space opens "Move bar to"
 *    Top / Bottom / Left / Right; the current edge is checked and disabled
 *    (WCAG 2.5.7: every drag has a non-drag way).
 *  - Dragging the grip lifts a see-through copy of the bar. All 4 edges show
 *    a faint dashed outline in the bar's shape; the nearest fills in and the
 *    bar snaps there on release. Escape cancels.
 *  - Hover or focus tints the whole bar and shows "Drag to move, or click for
 *    options".
 *  - After a move: a live message ("Top bar moved to the left.") and focus
 *    back on the grip. Undo, Redo, Cancel and Save follow the layout stores
 *    (mc-bar-edges is one of them, dragOnlyEdit.tsx).
 * Checkpoint 107 (Muna, "share the edge"): a bar dropped on an edge that has
 * a bar stacks with it there; nothing swaps (lib/shellLayout.ts moveBarTo).
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { Check, GripHorizontal, GripVertical } from 'lucide-react'

import { OverlayPortal } from '../../components/overlayRoot'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu'
import { useIsMobile } from '../../hooks/useIsMobile'
import { i18nT } from '../../i18n/t'
import { useEditOption } from '../../lib/editOption'
import { announceLayout, barsOnEdge, moveBarTo, useBarEdges, useBarOrder, useLayoutEditing, type BarKind, type WindowEdge } from '../../lib/shellLayout'
import { zoneLabel } from './barItems'
import './barMove.css'

const EDGES: readonly WindowEdge[] = ['top', 'bottom', 'left', 'right']
export const isSideEdge = (e: WindowEdge) => e === 'left' || e === 'right'

/** Whether 1c's bar grips show now (desktop, 1c, edit mode). */
export function useBarMoveOn(): boolean {
  const option = useEditOption()
  const editing = useLayoutEditing()
  const phone = useIsMobile()
  return option === 'quiet' && editing && !phone
}

/** How thick `bar` is on an edge, for the drop previews. */
function thickness(bar: BarKind, side: boolean, el: Element | null): number {
  const r = el?.getBoundingClientRect()
  const now = r ? (side ? r.width : r.height) : 0
  const sideNow = el?.getAttribute('data-edge') === 'left' || el?.getAttribute('data-edge') === 'right'
  // Same orientation as now: its own size. Turned: a plain default.
  if (r && sideNow === side && now > 0) return now
  if (bar === 'sidebar') return side ? 236 : 52
  return side ? 52 : bar === 'top' ? 42 : 36
}

function edgeName(e: WindowEdge): string { return i18nT(`nav.layout_bar_edge_${e}`) }
const barName = (k: BarKind) => zoneLabel(k === 'top' ? 'top' : k === 'bottom' ? 'bottom' : 'sidebar')

export function BarMoveGrip({ bar }: { bar: BarKind }) {
  const on = useBarMoveOn()
  const edges = useBarEdges()
  useBarOrder()
  const edge = edges[bar]
  const side = isSideEdge(edge)
  const [open, setOpen] = useState(false)
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null)
  const [drag, setDrag] = useState<{ x: number; y: number; dx: number; dy: number; w: number; h: number; near: WindowEdge; shell: DOMRect; place: 'outer' | 'inner'; stack: number } | null>(null)
  const grip = useRef<HTMLButtonElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const barEl = () => grip.current?.closest('[data-move-bar]') ?? null
  const name = zoneLabel(bar === 'top' ? 'top' : bar === 'bottom' ? 'bottom' : 'sidebar')

  const tint = (v: boolean) => { const el = barEl(); if (el) { if (v) el.setAttribute('data-bar-tint', ''); else el.removeAttribute('data-bar-tint') } }
  const showTip = () => {
    const r = grip.current?.getBoundingClientRect()
    if (r) setTip(side ? { x: r.right + 8, y: r.top + r.height / 2 } : { x: r.left, y: r.bottom + 8 })
    tint(true)
  }
  const hideTip = () => { setTip(null); tint(false) }
  useEffect(() => () => tint(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  // Checkpoint 106: Escape hides the tip (WCAG 1.4.13) and goes no further.
  useEffect(() => {
    if (!tip) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') hideTip() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [tip]) // eslint-disable-line react-hooks/exhaustive-deps

  const move = (to: WindowEdge, place: 'outer' | 'inner' = 'outer') => {
    const others = barsOnEdge(to).filter(k => k !== bar)
    if (to === edge && !others.length) return
    moveBarTo(bar, to, place)
    // Checkpoint 107: on a shared edge, the message names the bar it now
    // sits beside and on which side (WCAG 3.2.2: say what changed).
    const near = others.length ? (place === 'outer' ? others[0] : others[others.length - 1]) : null
    announceLayout(near
      ? i18nT(place === 'outer' ? 'nav.layout_bar_moved_outside' : 'nav.layout_bar_moved_inside', { bar: name, edge: edgeName(to).toLowerCase(), other: barName(near).toLowerCase() })
      : i18nT('nav.layout_bar_moved', { bar: name, edge: edgeName(to).toLowerCase() }))
    // The bar keeps its element; focus goes back to its grip once it is redrawn.
    requestAnimationFrame(() => requestAnimationFrame(() => grip.current?.focus()))
  }

  // The see-through copy: the bar's own drawing, cloned once per drag.
  const dragging = drag !== null
  useEffect(() => {
    const host = ghost.current
    const el = barEl()
    if (!dragging || !host || !el) return
    const copy = el.cloneNode(true) as HTMLElement
    copy.removeAttribute('data-bar-tint')
    copy.style.gridArea = ''
    copy.style.width = '100%'
    copy.style.height = '100%'
    host.replaceChildren(copy)
  }, [dragging]) // eslint-disable-line react-hooks/exhaustive-deps

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    // The grip is a menu button: a press that does not move opens the menu
    // on release, so Radix must not open it on pointerdown.
    e.preventDefault()
    const shellEl = document.querySelector<HTMLElement>('[data-testid="dashboard-shell"]')
    const r = barEl()?.getBoundingClientRect()
    if (!shellEl || !r) return
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    let near: WindowEdge = edge
    let place: 'outer' | 'inner' = 'outer'
    // Checkpoint 107: how deep the bars already on `e` reach in from the
    // window's edge, so the drop can go outside them or inside them.
    const stackDepth = (e: WindowEdge) => barsOnEdge(e).filter(k => k !== bar).reduce((sum, k) => {
      const el = document.querySelector(`[data-move-bar="${k}"]`)?.getBoundingClientRect()
      return el ? sum + (isSideEdge(e) ? el.width : el.height) : sum
    }, 0)
    const nearest = (x: number, y: number, s: DOMRect): WindowEdge => {
      const d: [WindowEdge, number][] = [['top', y - s.top], ['bottom', s.bottom - y], ['left', x - s.left], ['right', s.right - x]]
      return d.sort((a, b) => a[1] - b[1])[0][0]
    }
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return
      if (!moved) document.documentElement.setAttribute('data-bar-dragging', '')
      moved = true
      hideTip()
      const s = shellEl.getBoundingClientRect()
      near = nearest(ev.clientX, ev.clientY, s)
      // On a shared edge the pointer picks the slot, as the docking guide's
      // shaded area shows where it docks (Visual Studio): over the outer half
      // of the bars there, outside them; else inside, next to the page.
      const depth = stackDepth(near)
      const d = near === 'top' ? ev.clientY - s.top : near === 'bottom' ? s.bottom - ev.clientY : near === 'left' ? ev.clientX - s.left : s.right - ev.clientX
      place = depth > 0 && d < depth / 2 ? 'outer' : 'inner'
      setDrag({ x: ev.clientX, y: ev.clientY, dx: start.x - r.left, dy: start.y - r.top, w: r.width, h: r.height, near, shell: s, place, stack: depth })
    }
    const end = (commit: boolean) => {
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('keydown', onKey, true)
      document.body.style.cursor = ''
      // Cleared after this key's other listeners have run (toolbarEdit.tsx reads it).
      window.setTimeout(() => document.documentElement.removeAttribute('data-bar-dragging'), 0)
      setDrag(null)
      if (!moved) { if (commit) setOpen(true); return }
      if (commit) move(near, place)
      else requestAnimationFrame(() => grip.current?.focus())
    }
    const onUp = () => end(true)
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false) } }
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('keydown', onKey, true)
    document.body.style.cursor = 'grabbing'
  }

  if (!on) return null
  const Icon = side ? GripHorizontal : GripVertical
  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <button
            ref={grip}
            type="button"
            aria-label={i18nT('nav.layout_bar_move_label', { bar: name.toLowerCase() })}
            data-testid={`layout-bar-grip-${bar}`}
            onPointerDown={onPointerDown}
            onMouseEnter={showTip}
            onMouseLeave={hideTip}
            onFocus={e => { if (e.currentTarget.matches(':focus-visible')) showTip(); else tint(true) }}
            onBlur={hideTip}
            className={`relative z-[75] flex h-6 w-6 shrink-0 cursor-grab items-center justify-center rounded-md border-none bg-transparent text-muted hover:bg-text/10 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing ${dragging ? 'cursor-grabbing' : ''}`}
          >
            <Icon size={16} aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side={side ? 'right' : edge === 'bottom' ? 'top' : 'bottom'} align="start" className="min-w-[160px]">
          <DropdownMenuLabel>{i18nT('nav.layout_bar_move_to')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={edge}>
            {EDGES.map(x => (
              <DropdownMenuRadioItem key={x} value={x} disabled={x === edge} onSelect={() => move(x)} data-testid={`layout-bar-move-${bar}-${x}`}>
                <span className="flex w-4 shrink-0 justify-center">{x === edge && <Check size={14} aria-hidden="true" />}</span>
                {edgeName(x)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {tip && !open && (
        <OverlayPortal>
          <div
            data-escape-tip=""
            aria-hidden="true"
            className={`pointer-events-none fixed z-[9999] whitespace-nowrap rounded-md border border-border bg-card px-2.5 py-1 text-[13px] font-medium text-text shadow-lg ${side ? '-translate-y-1/2' : ''}`}
            style={{ left: tip.x, top: tip.y }}
          >
            {i18nT('nav.layout_bar_move_tip')}
          </div>
        </OverlayPortal>
      )}
      {drag && (
        <OverlayPortal>
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[9998]" data-testid="layout-bar-drag">
            {EDGES.map(x => {
              const s = drag.shell, G = 4
              const t = thickness(bar, isSideEdge(x), barEl())
              const lit = x === drag.near
              // Checkpoint 107: on a shared edge the lit area sits where the
              // bar will dock, outside or inside the bars there (Visual
              // Studio's shaded docking area).
              const o = G + (lit && drag.place === 'inner' ? drag.stack : 0)
              const style = x === 'top' ? { left: s.left + G, top: s.top + o, width: s.width - 2 * G, height: t }
                : x === 'bottom' ? { left: s.left + G, top: s.bottom - o - t, width: s.width - 2 * G, height: t }
                  : x === 'left' ? { left: s.left + o, top: s.top + G, width: t, height: s.height - 2 * G }
                    : { left: s.right - o - t, top: s.top + G, width: t, height: s.height - 2 * G }
              return (
                <div
                  key={x}
                  data-edge-preview={x}
                  data-near={lit ? '' : undefined}
                  data-place={lit && drag.stack > 0 ? drag.place : undefined}
                  className={`fixed rounded-lg border-2 transition-colors ${lit ? 'border-solid border-accent bg-accent-subtle/80' : 'border-dashed border-text/25 bg-transparent'}`}
                  style={style}
                />
              )
            })}
            <div
              ref={ghost}
              className="fixed overflow-hidden rounded-lg opacity-50 shadow-2xl ring-1 ring-accent [&_*]:!pointer-events-none"
              style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w, height: drag.h }}
            />
          </div>
        </OverlayPortal>
      )}
    </>
  )
}
