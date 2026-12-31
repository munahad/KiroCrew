/**
 * How items look in the bars (icon only, or icon and label), each bar's
 * Show setting, and which items a bar holds.
 *
 * Until checkpoint 62 this file also held the bars' free cell grid. The bars
 * now use Left / Center / Right groups (lib/barGroups.ts). `normalize` stays:
 * the sidebar's free row grid (lib/sidebarGrid.ts) still uses it.
 */
import { useEffect, useState } from 'react'

import { safeGetItem, safeRemoveItem, safeSetItem } from '../utils/safeStorage'
import {
  FEEDBACK_ITEM, LOGO_ITEM, WIDGET_ITEMS, readLogoPlace, readPlace, readShellPlacement, SEARCH_ITEM, type BarZone,
} from './shellLayout'

/** Every item and bar back to the bars' Show setting (Reset). */
export function clearBarStyles(): void {
  safeRemoveItem(STYLE_KEY)
  safeRemoveItem(BAR_STYLE_KEY)
  window.dispatchEvent(new Event(STYLE_EVENT))
}

/* ── How an item shows in a bar ──
   Every item keeps its icon and label wherever it is dropped, so a move never
   changes how it looks. The user can switch one to its icon only, per item,
   from the edit panel. Search and the other widgets have their own forms. */

export type ItemStyle = 'label' | 'icon'
const STYLE_KEY = 'mc-bar-item-style'
const STYLE_EVENT = 'mc:bar-item-style-changed'
// Each bar's own Show setting (design exploration, the Tiles panel): an item
// with no choice of its own follows its bar. The bars start as icon only.
const BAR_STYLE_KEY = 'mc-bar-style'
const BAR_STYLE_DEFAULT: Record<BarZone, ItemStyle> = { top: 'icon', bottom: 'icon' }

function readStyles(): Record<string, ItemStyle> {
  try {
    const v = JSON.parse(safeGetItem(STYLE_KEY) ?? '{}') as Record<string, unknown>
    return Object.fromEntries(Object.entries(v).filter(([, s]) => s === 'icon' || s === 'label')) as Record<string, ItemStyle>
  } catch {
    return {}
  }
}

/** Checkpoint 114 (bug fix, bar-grid-icon-only-research.md part 1b): an item
 *  arriving in a bar keeps how it looked, so a drop never turns it into an
 *  icon on its own (the 2026-11-11 rule). From the sidebar or Not shown it
 *  keeps its words; from the other bar it keeps that bar's look. Search keeps
 *  its own field-or-icon form. The bar's own setting (setBarStyle) still sets
 *  every item in it at once. */
export function arriveInBar(zone: BarZone, id: string): void {
  if (id === SEARCH_ITEM) return
  const m = readStyles()
  const other: BarZone = zone === 'top' ? 'bottom' : 'top'
  const was = m[id] ?? (barIds(other).includes(id) ? readBarStyle(other) : 'label')
  if (m[id] === was) return
  m[id] = was
  safeSetItem(STYLE_KEY, JSON.stringify(m))
  window.dispatchEvent(new Event(STYLE_EVENT))
}

/** How an item will look in a bar: its own choice, else the bar's setting. */
export function styleInBar(zone: BarZone, id: string): ItemStyle {
  if (barIds(zone).includes(id)) return readStyles()[id] ?? ownDefault(id, zone)
  return ownDefault(id, zone)
}

export function readBarStyle(zone: BarZone): ItemStyle {
  try {
    const v = (JSON.parse(safeGetItem(BAR_STYLE_KEY) ?? '{}') as Record<string, unknown>)[zone]
    return v === 'icon' || v === 'label' ? v : BAR_STYLE_DEFAULT[zone]
  } catch {
    return BAR_STYLE_DEFAULT[zone]
  }
}

/** Set a whole bar's Show setting: its items drop their own choice and follow it. */
export function setBarStyle(zone: BarZone, style: ItemStyle): void {
  let all: Record<string, unknown> = {}
  try { all = JSON.parse(safeGetItem(BAR_STYLE_KEY) ?? '{}') as Record<string, unknown> } catch { all = {} }
  all[zone] = style
  safeSetItem(BAR_STYLE_KEY, JSON.stringify(all))
  const m = readStyles()
  for (const id of barIds(zone)) delete m[id]
  safeSetItem(STYLE_KEY, JSON.stringify(m))
  window.dispatchEvent(new Event(STYLE_EVENT))
}

/** The bar an item sits in, if any. */
function barOf(id: string): BarZone | null {
  if (barIds('top').includes(id)) return 'top'
  if (barIds('bottom').includes(id)) return 'bottom'
  return null
}

export function setItemStyle(id: string, style: ItemStyle): void {
  const m = readStyles()
  const bar = barOf(id)
  // Matching its bar's setting means no choice of its own.
  if (bar && style === ownDefault(id, bar)) delete m[id]
  else m[id] = style
  safeSetItem(STYLE_KEY, JSON.stringify(m))
  window.dispatchEvent(new Event(STYLE_EVENT))
}

/** Checkpoint 121 (cp120 test, must-fix): Request a Feature shows its words
 *  (production's pill) until the person picks icon only for it; it does not
 *  follow the bar's icon-only start. Every other item follows its bar.
 *  shortcut: a whole-bar Show setting does not turn it to an icon either. */
const ownDefault = (id: string, bar: BarZone): ItemStyle => (id === FEEDBACK_ITEM ? 'label' : readBarStyle(bar))

/** Each item's style, kept current. Unset means icon and label. */
export function useItemStyle(): (id: string) => ItemStyle {
  const [m, setM] = useState(readStyles)
  useEffect(() => {
    const sync = () => setM(readStyles())
    window.addEventListener(STYLE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(STYLE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  // An item without its own choice follows its bar's setting.
  return (id: string) => {
    if (m[id]) return m[id]
    const bar = barOf(id)
    return bar ? ownDefault(id, bar) : 'label'
  }
}

/** A bar's Show setting, kept current. */
export function useBarStyle(zone: BarZone): ItemStyle {
  const [v, setV] = useState(() => readBarStyle(zone))
  useEffect(() => {
    const sync = () => setV(readBarStyle(zone))
    window.addEventListener(STYLE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(STYLE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [zone])
  return v
}

/** Every item in a bar: the logo (if there), its widgets, then its placed items. */
export function barIds(zone: BarZone): string[] {
  return [...(readLogoPlace() === zone ? [LOGO_ITEM] : []), ...WIDGET_ITEMS.filter(id => readPlace(id) === zone), ...readShellPlacement()[zone]]
}

/* ── Layout ── */

type Cols = Record<string, number>

/** Order by start cell, then make every item fit: no overlaps, inside 0..n.
 *  Too many items for the bar: they keep their order and run past the end. */
export function normalize(ids: readonly string[], want: Cols, span: (id: string) => number, n: number): Cols {
  const order = ids.map((id, i) => ({ id, i })).sort((a, b) => want[a.id] - want[b.id] || a.i - b.i).map(x => x.id)
  const out: Cols = {}
  let end = 0
  for (const id of order) { out[id] = Math.max(want[id], end, 0); end = out[id] + span(id) }
  let start = n
  for (const id of [...order].reverse()) { out[id] = Math.min(out[id], start - span(id)); start = out[id] }
  end = 0
  for (const id of order) { out[id] = Math.max(out[id], end, 0); end = out[id] + span(id) }
  return out
}
