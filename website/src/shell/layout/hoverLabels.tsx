/**
 * Hover labels for icon-only items (design exploration).
 *
 * Outside Edit layout, any item that shows only its icon names itself on hover
 * or keyboard focus, in the same styled label the collapsed sidebar's page
 * rows already use: items in the top and bottom bars, and the widgets (search,
 * remote Crews, Back and forward, status, You) in a collapsed sidebar. The
 * browser's own `title` tooltip is held back while the label shows, so the two
 * never appear together. An item with a status (connection, say) reads its
 * name, then the status.
 *
 * One listener for the whole shell, so every icon-only item gets the label
 * without each component wiring its own.
 *
 * In option 1's edit mode (checkpoint 56) every item names itself on hover or
 * keyboard focus, in the same label, ABOVE the item, so it never covers the
 * item's handle or its ‹ › ⋯ beside it. In the top bar, with no room above,
 * it shows below the bar instead. A sidebar row's label shows to the right of
 * the sidebar (note 86), where the sidebar's edge cannot clip it.
 */
import { useEffect, useState } from 'react'

import { OverlayPortal } from '../../components/overlayRoot'
import { isLayoutEditing, isWidgetItem, useLayoutEditing } from '../../lib/shellLayout'
import { setCompactBarDelay } from '../../components/InstantTip'
import { useDragOnlyEditing } from './dragOnlyEdit'
import { readPickedName } from './pickedTemplate'
import { i18nT } from '../../i18n/t'

interface Tip { text: string; status?: string; x: number; y: number; side: 'below' | 'above' | 'right' }

/** The element that names the hovered part: the nearest one with a name. */
function namedAt(target: Element, cell: Element): HTMLElement | null {
  let el: Element | null = target
  while (el && el !== cell.parentElement) {
    if (el instanceof HTMLElement && (el.getAttribute('aria-label') || el.getAttribute('title') || el.dataset.hlTitle)) return el
    el = el.parentElement
  }
  return cell.querySelector<HTMLElement>('[aria-label], [title]')
}

/** Icon only: the cell shows no words of its own. */
const iconOnly = (cell: HTMLElement) => (cell.innerText || '').trim().length === 0

const COMPACT_DELAY_MS = 500
const isCompact = () => readPickedName() === i18nT('nav.layout_tb_tpl_compact')
// Checkpoint 105: Compact's top-bar icons with their own tooltip (Back,
// Forward, the readouts, the bell) wait the same ~0.5 s (components/InstantTip).
setCompactBarDelay(el => (isCompact() && !isLayoutEditing() && el.closest('header.topbar-glass') ? COMPACT_DELAY_MS : null))

export function HoverLabels() {
  const editing = useLayoutEditing()
  const dragOnly = useDragOnlyEditing()
  const [tip, setTip] = useState<Tip | null>(null)

  // Option 1's edit mode: every item's name, above it.
  useEffect(() => {
    if (!dragOnly) return
    let timer: number | undefined
    let current: Element | null = null
    const hide = () => { window.clearTimeout(timer); current = null; setTip(null) }
    const show = (target: Element) => {
      const item = target.closest<HTMLElement>('[data-layout-item]')
      if (!item) { hide(); return }
      if (item === current) return
      current = item
      const text = item.getAttribute('aria-label') ?? ''
      if (!text) { hide(); return }
      // The whole cell or row (item, handle and controls), so the label clears them all.
      const cell = item.closest('[data-bar-item], [data-column-row], [data-testid="sidebar-logo-item"]') ?? item
      const box = cell.getBoundingClientRect()
      window.clearTimeout(timer)
      // Note 86: a sidebar row names itself to the right of the sidebar, so
      // the sidebar's edge never clips the label (Account & Settings).
      if (!cell.matches('[data-bar-item]')) {
        const edge = (cell.closest('nav, aside') ?? cell).getBoundingClientRect().right
        timer = window.setTimeout(() => setTip({ text, x: Math.max(edge, box.right) + 8, y: box.top + box.height / 2, side: 'right' }), 250)
        return
      }
      const below = box.top < 36
      // Note 165: a bottom bar item's controls sit above it, so its name
      // goes above them rather than over them.
      const strip = cell.closest('[data-bar-grid="bottom"]') ? cell.querySelector('[data-testid="layout-item-controls"]') : null
      timer = window.setTimeout(() => {
        const top = strip ? Math.min(box.top, strip.getBoundingClientRect().top) : box.top
        setTip({ text, x: box.left + box.width / 2, y: below ? box.bottom + 6 : top - 6, side: below ? 'below' : 'above' })
      }, 250)
    }
    const over = (e: PointerEvent) => { if (e.target instanceof Element) show(e.target) }
    const focus = (e: FocusEvent) => { if (e.target instanceof Element && (e.target as HTMLElement).matches(':focus-visible')) show(e.target) }
    const out = (e: PointerEvent) => {
      const to = e.relatedTarget as Element | null
      if (!to || !to.closest('[data-layout-item], [data-bar-item], [data-column-row]')) hide()
    }
    // Checkpoint 106: Escape hides the name (WCAG 1.4.13); the toolbar sees
    // it open and does not cancel.
    // Marked handled when a name was showing, so 1a's Escape (which may run
    // after this one) does not also leave edit mode.
    const key = (e: KeyboardEvent) => { if (e.key !== 'Escape') return; if (document.querySelector('[data-testid="hover-label"], [data-testid="edit-hover-label"]')) e.preventDefault(); hide() }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerover', over)
    window.addEventListener('pointerout', out)
    window.addEventListener('focusin', focus)
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('dragstart', hide, true)
    window.addEventListener('scroll', hide, true)
    return () => {
      hide()
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerover', over)
      window.removeEventListener('pointerout', out)
      window.removeEventListener('focusin', focus)
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('dragstart', hide, true)
      window.removeEventListener('scroll', hide, true)
    }
  }, [dragOnly])

  useEffect(() => {
    if (editing) { if (!dragOnly) setTip(null); return }
    let held: HTMLElement | null = null
    let timer: number | undefined
    const innerHeld = new Set<HTMLElement>()
    const release = () => {
      if (held?.dataset.hlTitle !== undefined) { held.setAttribute('title', held.dataset.hlTitle); delete held.dataset.hlTitle }
      held = null
      for (const t of innerHeld) { if (t.dataset.hlTitle !== undefined) { t.setAttribute('title', t.dataset.hlTitle); delete t.dataset.hlTitle } }
      innerHeld.clear()
    }
    const hide = () => { window.clearTimeout(timer); release(); setTip(null) }

    const show = (target: Element) => {
      const bar = target.closest<HTMLElement>('[data-bar-grid] [data-bar-item]')
      const row = bar ? null : target.closest<HTMLElement>('[data-column-row]')
      const cell = bar ?? (row && isWidgetItem(row.dataset.columnRow ?? '') ? row : null)
      // Checkpoint 105 (Compact): a top-bar icon inside a cell that also shows
      // words (the Crews switcher's chevron, the readouts' System metrics)
      // still names itself; elsewhere the whole cell must be icon only.
      const compact = isCompact() && !!bar?.closest('header.topbar-glass')
      if (!cell) { hide(); return }
      const named = namedAt(target, cell)
      if (!named) { hide(); return }
      if (!(compact ? iconOnly(named) : iconOnly(cell))) { hide(); return }
      // Checkpoint 104 (cp101 test F4): a control with a tooltip of its own
      // (Back and Forward: HoverTip, linked by aria-describedby) shows only
      // that one, never ours beside it.
      if (named.closest('[aria-describedby]')) { hide(); return }
      const name = named.getAttribute('aria-label') ?? ''
      const title = named.dataset.hlTitle ?? named.getAttribute('title') ?? ''
      const text = name || title
      if (!text) { hide(); return }
      // Hold the browser's tooltip back while ours shows: the named element's
      // own title, and (checkpoint 105) any title inside the cell, such as a
      // bar item's inner button.
      if (held !== named) { release(); if (named.hasAttribute('title')) { named.dataset.hlTitle = title; named.removeAttribute('title') }; held = named }
      for (const t of cell.querySelectorAll<HTMLElement>('[title]')) { t.dataset.hlTitle = t.getAttribute('title') ?? ''; t.removeAttribute('title'); innerHeld.add(t) }
      const r = named.getBoundingClientRect()
      const inBottom = !!cell.closest('[data-bar-grid="bottom"]')
      const side: Tip['side'] = row ? 'right' : inBottom ? 'above' : 'below'
      // Compact names the icon only ("Your account", not its second name).
      const status = !compact && name && title && title !== name ? title : undefined
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setTip({
        text, status,
        x: side === 'right' ? r.right + 8 : r.left + r.width / 2,
        y: side === 'right' ? r.top + r.height / 2 : side === 'above' ? r.top - 6 : r.bottom + 6,
        side,
      // Checkpoint 104: Compact waits about 0.5 s (its spec, NN/g).
      }), compact ? COMPACT_DELAY_MS : 250)
    }
    const over = (e: PointerEvent) => { if (e.target instanceof Element) show(e.target) }
    const focus = (e: FocusEvent) => { if (e.target instanceof Element && (e.target as HTMLElement).matches(':focus-visible')) show(e.target) }
    const out = (e: PointerEvent) => {
      const to = e.relatedTarget as Element | null
      if (!to || !to.closest('[data-bar-item], [data-column-row]')) hide()
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    window.addEventListener('pointerover', over)
    window.addEventListener('pointerout', out)
    window.addEventListener('focusin', focus)
    window.addEventListener('focusout', hide)
    window.addEventListener('pointerdown', hide, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('scroll', hide, true)
    return () => {
      hide()
      window.removeEventListener('pointerover', over)
      window.removeEventListener('pointerout', out)
      window.removeEventListener('focusin', focus)
      window.removeEventListener('focusout', hide)
      window.removeEventListener('pointerdown', hide, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('scroll', hide, true)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  if (!tip || (editing && !dragOnly)) return null
  const transform = tip.side === 'right' ? 'translateY(-50%)' : tip.side === 'above' ? 'translate(-50%, -100%)' : 'translateX(-50%)'
  return (
    <OverlayPortal>
      <div
        role="tooltip"
        data-testid={editing ? 'edit-hover-label' : 'hover-label'}
        // Checkpoint 106: an open name takes Escape before edit mode does.
        data-escape-tip=""
        className="pointer-events-none fixed z-[9999] flex max-w-[320px] items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1 text-[13px] font-medium text-text shadow-lg"
        style={{ left: tip.x, top: tip.y, transform }}
      >
        <span className="whitespace-nowrap">{tip.text}</span>
        {tip.status && <span className="truncate text-[12px] font-normal text-muted">{tip.status}</span>}
      </div>
    </OverlayPortal>
  )
}
