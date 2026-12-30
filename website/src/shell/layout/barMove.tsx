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
 * Checkpoint 109 (Muna): on a taken edge the drop spot decides between two
 * results, as Adobe's panel drop zones do ("the drop zone decides"): over
 * either end of a bar there, the bar joins its row side by side (each about
 * half, Office CommandBar.RowIndex rows); elsewhere it gets its own row, as
 * before. The preview names the result before release; the menu offers both.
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
import { BAR_MOVES_ON, announceLayout, barRowsOnEdge, barsOnEdge, moveBarTo, useBarBeside, useBarEdges, useBarOrder, useLayoutEditing, type BarKind, type BarPlace, type WindowEdge } from '../../lib/shellLayout'
import { zoneLabel } from './barItems'
import './barMove.css'

const EDGES: readonly WindowEdge[] = ['top', 'bottom', 'left', 'right']
export const isSideEdge = (e: WindowEdge) => e === 'left' || e === 'right'

/** Whether 1c's bar grips show now (desktop, 1c, edit mode). */
export function useBarMoveOn(): boolean {
  const option = useEditOption()
  const editing = useLayoutEditing()
  const phone = useIsMobile()
  // Checkpoint 114 (Muna): whole-bar moves are off; bars stay on their edges.
  return BAR_MOVES_ON && option === 'quiet' && editing && !phone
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
/** The rows on `edge` without `bar` (where it could go). */
const rowsWithout = (bar: BarKind, edge: WindowEdge) => barRowsOnEdge(edge).map(r => r.filter(k => k !== bar)).filter(r => r.length > 0)
/** A bar's drawn box, or null when it is not drawn now. */
const boxOf = (k: BarKind) => {
  const r = document.querySelector(`[data-move-bar="${k}"]`)?.getBoundingClientRect()
  return r && r.width > 0 && r.height > 0 ? r : null
}

export function BarMoveGrip({ bar }: { bar: BarKind }) {
  const on = useBarMoveOn()
  const edges = useBarEdges()
  useBarOrder()
  useBarBeside()
  const edge = edges[bar]
  const side = isSideEdge(edge)
  const [open, setOpen] = useState(false)
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null)
  const [drag, setDrag] = useState<{ x: number; y: number; dx: number; dy: number; w: number; h: number; near: WindowEdge; shell: DOMRect; place: BarPlace; stack: number; row?: { at: number; depth: number; target: BarKind } } | null>(null)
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

  const move = (to: WindowEdge, place: BarPlace = 'outer', target?: BarKind) => {
    const others = barsOnEdge(to).filter(k => k !== bar)
    if (to === edge && !others.length) return
    moveBarTo(bar, to, place, target)
    // Checkpoint 107: on a shared edge, the message names the bar it now
    // sits beside and on which side (WCAG 3.2.2: say what changed).
    const beside = place === 'start' || place === 'end'
    const near = beside ? target ?? null : others.length ? (place === 'outer' ? others[0] : others[others.length - 1]) : null
    announceLayout(near
      ? i18nT(beside ? 'nav.layout_bar_moved_beside' : place === 'outer' ? 'nav.layout_bar_moved_outside' : 'nav.layout_bar_moved_inside', { bar: name, edge: edgeName(to).toLowerCase(), other: barName(near).toLowerCase() })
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
    let place: BarPlace = 'outer'
    let target: BarKind | undefined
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
      target = undefined
      // Checkpoint 109: over either end quarter of a one-bar row there, the
      // bar joins that row side by side, as a panel dropped on another
      // panel's edge zone docks beside it (Adobe). The quarter is my own
      // number (no source; closest is Adobe's zone at the panel's edge).
      let row: { at: number; depth: number; target: BarKind } | undefined
      if (depth > 0 && d < depth) {
        let at = 0
        for (const rw of rowsWithout(bar, near)) {
          const t = Math.max(0, ...rw.map(k => { const b = boxOf(k); return b ? (isSideEdge(near) ? b.width : b.height) : 0 }))
          if (d >= at && d < at + t) {
            const along = isSideEdge(near) ? (ev.clientY - s.top) / s.height : (ev.clientX - s.left) / s.width
            if (rw.length === 1 && (along < 0.25 || along > 0.75)) {
              place = along < 0.25 ? 'start' : 'end'
              target = rw[0]
              row = { at, depth: t, target: rw[0] }
            }
            break
          }
          at += t
        }
      }
      setDrag({ x: ev.clientX, y: ev.clientY, dx: start.x - r.left, dy: start.y - r.top, w: r.width, h: r.height, near, shell: s, place, stack: depth, row })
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
      if (commit) move(near, place, target)
      else requestAnimationFrame(() => grip.current?.focus())
    }
    const onUp = () => end(true)
    const onKey = (ev: KeyboardEvent) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(false) } }
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('keydown', onKey, true)
    document.body.style.cursor = 'grabbing'
  }

  // The menu's checked row: this edge alone, its own row, or next to a bar.
  const myRow = barRowsOnEdge(edge).find(rw => rw.includes(bar)) ?? [bar]
  const mate = myRow.find(k => k !== bar)
  const current = mate ? `${edge}:beside:${mate}` : rowsWithout(bar, edge).length ? `${edge}:row` : edge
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
          {/* Checkpoint 109: an edge with a bar on it offers both results,
              its own row or next to that bar (WCAG 2.5.7: a non-drag way to
              every drop). */}
          <DropdownMenuRadioGroup value={current}>
            {EDGES.flatMap(x => {
              const rows = rowsWithout(bar, x)
              const item = (value: string, label: string, onPick: () => void, testid: string) => (
                <DropdownMenuRadioItem key={value} value={value} disabled={value === current} onSelect={onPick} data-testid={testid}>
                  <span className="flex w-4 shrink-0 justify-center">{value === current && <Check size={14} aria-hidden="true" />}</span>
                  {label}
                </DropdownMenuRadioItem>
              )
              if (!rows.length) return [item(x, edgeName(x), () => move(x), `layout-bar-move-${bar}-${x}`)]
              return [
                item(`${x}:row`, i18nT(isSideEdge(x) ? 'nav.layout_bar_place_column' : 'nav.layout_bar_place_row', { edge: edgeName(x) }), () => move(x, 'outer'), `layout-bar-move-${bar}-${x}`),
                ...rows.filter(rw => rw.length === 1).map(rw => item(`${x}:beside:${rw[0]}`, i18nT('nav.layout_bar_place_beside', { edge: edgeName(x), other: barName(rw[0]).toLowerCase() }), () => move(x, 'end', rw[0]), `layout-bar-move-${bar}-${x}-beside-${rw[0]}`)),
              ]
            })}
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
              const o = G + (lit && drag.row ? drag.row.at : lit && drag.place === 'inner' ? drag.stack : 0)
              let style: { left: number; top: number; width: number; height: number } = x === 'top' ? { left: s.left + G, top: s.top + o, width: s.width - 2 * G, height: t }
                : x === 'bottom' ? { left: s.left + G, top: s.bottom - o - t, width: s.width - 2 * G, height: t }
                  : x === 'left' ? { left: s.left + o, top: s.top + G, width: t, height: s.height - 2 * G }
                    : { left: s.right - o - t, top: s.top + G, width: t, height: s.height - 2 * G }
              // Checkpoint 109: side by side, the lit area is the half of the
              // row the bar will take, at that row's depth and thickness.
              if (lit && drag.row) {
                const th = drag.row.depth
                if (x === 'bottom') style = { ...style, top: s.bottom - o - th }
                if (x === 'right') style = { ...style, left: s.right - o - th }
                style = isSideEdge(x) ? { ...style, width: th, height: style.height / 2, top: drag.place === 'start' ? style.top : style.top + style.height / 2 }
                  : { ...style, height: th, width: style.width / 2, left: drag.place === 'start' ? style.left : style.left + style.width / 2 }
              }
              // The result in words, inside the lit area (no source for the
              // label; closest is Visual Studio's docking guide, which shows
              // the result's shape only).
              const result = lit && drag.stack > 0 ? i18nT(drag.row ? 'nav.layout_bar_preview_beside' : isSideEdge(x) ? 'nav.layout_bar_preview_column' : 'nav.layout_bar_preview_row') : null
              return (
                <div
                  key={x}
                  data-edge-preview={x}
                  data-near={lit ? '' : undefined}
                  data-place={lit && drag.stack > 0 ? drag.place : undefined}
                  className={`fixed flex items-center justify-center overflow-hidden rounded-lg border-2 transition-colors ${lit ? 'border-solid border-accent bg-accent-subtle/80' : 'border-dashed border-text/25 bg-transparent'}`}
                  style={style}
                >
                  {result && <span data-testid="layout-bar-drag-result" className={`rounded bg-bg-elevated px-1.5 py-0.5 text-[12px] font-medium text-text shadow ${isSideEdge(x) ? '[writing-mode:vertical-rl]' : ''}`}>{result}</span>}
                </div>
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
