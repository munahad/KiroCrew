/**
 * The bars' Left / Center / Right groups (checkpoint 62, round 2).
 *
 * Gary's rule for horizontal bars: no free placement. Each bar has three
 * groups, and every item in a bar (pages, apps, window toggles, widgets and
 * the logo) sits in one of them, in order. Left packs from the left edge,
 * Center is centred, Right packs from the right edge. "Where I dropped it"
 * means the spot in a group's order, never a pixel position.
 *
 * Which bar an item is in still lives in the older stores (shellLayout.ts:
 * the placement lists, each widget's place key, the logo key). This store
 * only holds each bar's three ordered lists. Reading a bar keeps the members
 * the older stores name, in their stored group and order; a member with no
 * stored spot joins its default group (production Crew's top bar), else the
 * group "+" adds to (note 2b).
 */
import { useEffect, useState } from 'react'

import { safeGetItem, safeRemoveItem, safeSetItem } from '../utils/safeStorage'
import { arriveInBar, barIds } from './barGrid'
import {
  FEEDBACK_ITEM, FOCUS_ITEM, HISTORY_ITEM, LAYOUT_EDITING_EVENT, LAYOUT_RESET_EVENT, LOGO_ITEM, isLayoutEditing, NOTIFY_ITEM, REMOTE_ITEM, SEARCH_ITEM, STATUS_ITEM, moveItem, placesOf, setLogoPlace, useLogoPlace, useShellPlacement, useWidgetsIn,
  type BarZone,
} from './shellLayout'

export type BarGroup = 'left' | 'center' | 'right'
export const BAR_GROUPS: readonly BarGroup[] = ['left', 'center', 'right']
export type BarGroups = Record<BarGroup, string[]>

export const BAR_GROUPS_KEY = 'mc-bar-groups'
export const BAR_GROUPS_EVENT = 'mc:bar-groups-changed'

/** Production Crew's bars (note 8): Back/Forward and the Crews switcher on the
 *  left, search with focus mode in the centre, status and the bell on the
 *  right. The bottom bar ships empty. */
const DEFAULT_GROUPS: Record<BarZone, BarGroups> = {
  // The logo is in the top bar only in the A frames (note 12), first in Left.
  // Checkpoint 120: Request a Feature (FEEDBACK_ITEM) is its own item, just before the bell.
  top: { left: [LOGO_ITEM, HISTORY_ITEM, REMOTE_ITEM], center: [SEARCH_ITEM, FOCUS_ITEM], right: [STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM] },
  bottom: { left: [], center: [], right: [] },
}

/** Where an item joins a bar when no spot is given: a "+" click or Move to
 *  (note 2b): the end of the top bar's Right group, the end of the bottom
 *  bar's Left group. */
export const ADD_GROUP: Record<BarZone, BarGroup> = { top: 'right', bottom: 'left' }

type Stored = Partial<Record<BarZone, Partial<Record<BarGroup, unknown>>>>

function readStored(): Stored {
  try {
    const v = JSON.parse(safeGetItem(BAR_GROUPS_KEY) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Stored) : {}
  } catch {
    return {}
  }
}

const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [])

function defaultGroupOf(zone: BarZone, id: string): BarGroup {
  return BAR_GROUPS.find(g => DEFAULT_GROUPS[zone][g].includes(id)) ?? ADD_GROUP[zone]
}

/** A bar's three groups as drawn now: every member once, nothing else. */
export function readBarGroups(zone: BarZone): BarGroups {
  const members = barIds(zone)
  const stored = readStored()[zone]
  const out: BarGroups = { left: [], center: [], right: [] }
  const seen = new Set<string>()
  for (const g of BAR_GROUPS) {
    for (const id of stored ? strings(stored[g]) : DEFAULT_GROUPS[zone][g]) {
      if (members.includes(id) && !seen.has(id)) { out[g].push(id); seen.add(id) }
    }
  }
  for (const id of members) {
    if (seen.has(id)) continue
    // A logo arriving without a stored spot (the A frames' default, note 12)
    // leads its group, like the sidebar head it stands in for.
    if (id === LOGO_ITEM) out[defaultGroupOf(zone, id)].unshift(id)
    else out[defaultGroupOf(zone, id)].push(id)
  }
  return out
}

function writeBarGroups(zone: BarZone, groups: BarGroups): void {
  safeSetItem(BAR_GROUPS_KEY, JSON.stringify({ ...readStored(), [zone]: groups }))
  window.dispatchEvent(new Event(BAR_GROUPS_EVENT))
}

/** Both bars back to their default groups (Reset). */
export function clearBarGroups(): void {
  landed = null
  safeRemoveItem(BAR_GROUPS_KEY)
  window.dispatchEvent(new Event(BAR_GROUPS_EVENT))
}

/** The bar's items left to right: Left, then Center, then Right. */
export function barOrder(zone: BarZone): string[] {
  const g = readBarGroups(zone)
  return [...g.left, ...g.center, ...g.right]
}

/** The group an item is in, and its index there. */
export function groupOf(zone: BarZone, id: string): { group: BarGroup; index: number } | null {
  const g = readBarGroups(zone)
  for (const group of BAR_GROUPS) {
    const index = g[group].indexOf(id)
    if (index >= 0) return { group, index }
  }
  return null
}

/** Put `id` into `group` of `zone` at `index` (its end when omitted). It
 *  joins the bar if it was not in it. Refused moves (the logo into the bottom
 *  bar, say) change nothing. `index` counts the group's other items. */
export function placeInGroup(zone: BarZone, id: string, groupArg?: BarGroup, index?: number): void {
  // Note 87 (checkpoint 69): with no spot given ("Move to Top bar", "+"), the
  // logo leads the top bar's Left group; every other item joins the add group.
  const logoFirst = groupArg === undefined && index === undefined && id === LOGO_ITEM && zone === 'top'
  const group: BarGroup = logoFirst ? 'left' : groupArg ?? ADD_GROUP[zone]
  if (logoFirst) index = 0
  if (!placesOf(id).includes(zone)) return
  if (!barIds(zone).includes(id)) {
    arriveInBar(zone, id)
    moveItem(id, zone)
    if (!barIds(zone).includes(id)) return
  }
  const g = readBarGroups(zone)
  for (const x of BAR_GROUPS) g[x] = g[x].filter(y => y !== id)
  const list = g[group]
  const at = index == null || index < 0 || index > list.length ? list.length : index
  list.splice(at, 0, id)
  landed = { zone, id }
  // Note 33: a logo moved inside the A frames' top bar is the person's choice
  // now, so it stays there in every look.
  if (id === LOGO_ITEM) setLogoPlace(zone)
  writeBarGroups(zone, g)
}

/* Checkpoint 65 (note 15): the item that last landed in a bar, by any path
   (drag, arrows, a keyboard move, Move to). While editing it stays out of
   More, so a move into a full group shows where it went and keeps focus:
   the group's other items overflow instead. */
let landed: { zone: BarZone; id: string } | null = null
/** The item that last landed in `zone`, or null. */
export function lastLanded(zone: BarZone): string | null { return landed?.zone === zone ? landed.id : null }
/** Note 46: forget it when edit mode ends and on Reset. */
export function clearLanded(): void { landed = null }
if (typeof window !== 'undefined') {
  window.addEventListener(LAYOUT_RESET_EVENT, clearLanded)
  window.addEventListener(LAYOUT_EDITING_EVENT, () => { if (!isLayoutEditing()) clearLanded() })
}

/** One step left (-1) or right (+1) within the bar (note 7): past the next
 *  item in its group, or at the group's edge into the next group's near end.
 *  Returns whether it moved; at the bar's own ends it does not. */
export function stepInBar(zone: BarZone, id: string, delta: -1 | 1): boolean {
  lastCrossing = null
  const at = groupOf(zone, id)
  if (!at) return false
  const g = readBarGroups(zone)
  const list = g[at.group]
  const j = at.index + delta
  // Note 45: only a real move counts as landing (and as a logo choice).
  const moved = () => { landed = { zone, id }; if (id === LOGO_ITEM) setLogoPlace(zone) }
  if (j >= 0 && j < list.length) {
    ;[list[at.index], list[j]] = [list[j], list[at.index]]
    moved()
    writeBarGroups(zone, g)
    return true
  }
  const next = BAR_GROUPS[BAR_GROUPS.indexOf(at.group) + delta]
  if (!next) return false
  moved()
  lastCrossing = { id, zone, group: next }
  list.splice(at.index, 1)
  if (delta > 0) g[next].unshift(id)
  else g[next].push(id)
  writeBarGroups(zone, g)
  return true
}

/** The last step that crossed into another group, for its announcement
 *  ("Search moved to Top bar, right"); read once. */
let lastCrossing: { id: string; zone: BarZone; group: BarGroup } | null = null
export function takeGroupCrossing(id?: string): { zone: BarZone; group: BarGroup } | null {
  const c = lastCrossing
  lastCrossing = null
  return c && (id === undefined || c.id === id) ? { zone: c.zone, group: c.group } : null
}

/** Whether `stepInBar` would move `id`. */
export function canStepInBar(zone: BarZone, id: string, delta: -1 | 1): boolean {
  const at = groupOf(zone, id)
  if (!at) return false
  const g = readBarGroups(zone)
  const j = at.index + delta
  if (j >= 0 && j < g[at.group].length) return true
  const next = BAR_GROUPS[BAR_GROUPS.indexOf(at.group) + delta]
  return !!next
}

/** A bar's groups, kept current with every store they are read from. */
export function useBarGroups(zone: BarZone): BarGroups {
  // Membership changes re-render through these hooks.
  useShellPlacement()
  useLogoPlace()
  useWidgetsIn(zone)
  const [, setTick] = useState(0)
  useEffect(() => {
    const bump = () => setTick(t => t + 1)
    window.addEventListener(BAR_GROUPS_EVENT, bump)
    window.addEventListener('storage', bump)
    return () => {
      window.removeEventListener(BAR_GROUPS_EVENT, bump)
      window.removeEventListener('storage', bump)
    }
  }, [])
  return readBarGroups(zone)
}

/**
 * The group and index a drop at client-x `x` means inside `root`, which
 * holds three `[data-bar-group]` areas whose items carry `itemAttr`. The
 * group under the pointer, else the nearest one; the index counts the items
 * whose middle is left of the pointer, `dragId` itself not counted.
 */
export function groupSpotIn(root: Element | null, x: number, dragId: string | null, itemAttr: string): { group: BarGroup; index: number } | null {
  if (!root) return null
  const areas = [...root.querySelectorAll<HTMLElement>('[data-bar-group]')]
  if (areas.length === 0) return null
  let best: HTMLElement | null = null
  let dist = Infinity
  for (const a of areas) {
    const r = a.getBoundingClientRect()
    const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0
    if (d < dist) { dist = d; best = a }
  }
  if (!best) return null
  const group = best.dataset.barGroup as BarGroup
  const items = [...best.querySelectorAll<HTMLElement>(`[${itemAttr}]`)].filter(el => el.getAttribute(itemAttr) !== dragId)
  // Right's first items may sit behind its More button (at its left end).
  const hidden = (best.dataset.barHiddenBefore ?? '').split(',').filter(x => x && x !== dragId).length
  const index = hidden + items.filter(el => { const r = el.getBoundingClientRect(); return r.left + r.width / 2 < x }).length
  return { group, index }
}

/* ── More: the items that do not fit ──
   Checkpoint 72 (note 133): one More button (⋯) per bar, at the bar's right
   end. When the bar is full, items overflow from its fullest group first,
   from that group's inner end (the end farthest from the bar's edge), and
   Back/Forward, the logo and Search never overflow (note 137). The More list
   shows them under small Left / Center / Right headings. The real bar works
   this out from measured widths (barGridView.tsx) and publishes it, so
   option 3's drawing shows the same More. */

/** Items that always stay in the bar, never behind More (note 137). */
export const NEVER_MORE: ReadonlySet<string> = new Set([HISTORY_ITEM, LOGO_ITEM, SEARCH_ITEM])

/** The More button's width in px, gap included. */
export const MORE_PX = 34
/** The gap between items in a group, in px. */
export const ITEM_GAP = 6

export interface GroupSplit { shown: string[]; more: string[] }
export type BarSplit = Record<BarGroup, GroupSplit> & { tracks: string }
/** Equal sides, the middle sized to its items: Center at the true middle. */
export const EQUAL_TRACKS = 'minmax(0,1fr) auto minmax(0,1fr)'

/** About how wide an item is before it has been measured in a bar. */
export function guessItemWidth(id: string, iconOnly: boolean): number {
  if (id === SEARCH_ITEM) return iconOnly ? 32 : 244
  if (id === STATUS_ITEM) return 150
  if (id === HISTORY_ITEM) return 60
  // Crew tabs (checkpoint 64): Local, the sample Crew and the caret.
  if (id === REMOTE_ITEM) return 170
  if (id === NOTIFY_ITEM) return 32
  if (id === LOGO_ITEM) return 32
  return iconOnly ? 36 : 120
}

/** The grid tracks for a bar's `shown` items (see splitOverflow). */
export function barTracks(shown: BarGroups, width: (id: string) => number, total: number, extra: Partial<Record<BarGroup, number>> = {}, trackGap = 0, anyMore = false): string {
  if (total <= 0) return EQUAL_TRACKS
  const room = Math.max(0, total - 2 * trackGap)
  const need = (g: BarGroup) => shown[g].reduce((s, id) => s + width(id) + ITEM_GAP, 0) + (extra[g] ?? 0) + (g === 'right' && anyMore ? MORE_PX : 0)
  const side = (room - need('center')) / 2
  return need('left') <= side && need('right') <= side
    ? EQUAL_TRACKS
    : `${Math.ceil(need('left'))}px minmax(0,1fr) ${Math.ceil(need('right'))}px`
}

/**
 * Which items of a bar `total` px wide stay in it and which go behind its
 * one More (checkpoint 72, notes 133 and 137). `total` 0 (not laid out yet,
 * tests): everything shows.
 *
 * While the whole bar fits, nothing moves to More. Otherwise More takes its
 * place at the bar's right end, and items leave one at a time from the
 * fullest group, from its inner end, skipping Back/Forward, the logo, Search
 * and `keep` (the item that just landed, note 15), until the rest fits.
 *
 * `extra`: px each group needs besides its items (its padding while
 * editing, option 1's "+" in the add group); `trackGap`: the gap between
 * the three tracks. Both count, so an item never clips before More shows.
 *
 * `tracks` is the grid the bar draws: equal sides (Center at the true
 * middle) while both sides fit half of what Center leaves; otherwise each
 * side as wide as it needs, so a full group borrows its neighbour's unused
 * room before anything overflows (notes 114, 122), and Center sits in the
 * middle of what is left.
 */
export function splitOverflow(groups: BarGroups, width: (id: string) => number, total: number, extra: Partial<Record<BarGroup, number>> = {}, trackGap = 0, keep: string | null = null, sizes: { gap?: number; more?: number } = {}): BarSplit {
  // Note 143: option 3's drawing passes its own gap and More size (4px, 28px).
  const gap = sizes.gap ?? ITEM_GAP
  const morePx = sizes.more ?? MORE_PX
  const ex = (g: BarGroup) => extra[g] ?? 0
  const sum = (ids: readonly string[]) => ids.reduce((s, id) => s + width(id) + gap, 0)
  const shown: BarGroups = { left: [...groups.left], center: [...groups.center], right: [...groups.right] }
  const done = (anyMore: boolean): BarSplit => {
    const out = {} as BarSplit
    for (const g of BAR_GROUPS) out[g] = { shown: shown[g], more: groups[g].filter(id => !shown[g].includes(id)) }
    out.tracks = barTracks(shown, width, total, extra, trackGap, anyMore)
    return out
  }
  if (total <= 0) return done(false)
  const room = Math.max(0, total - 2 * trackGap)
  const used = () => BAR_GROUPS.reduce((s, g) => s + sum(shown[g]) + ex(g), 0)
  if (used() <= room) return done(false)
  const movable = (id: string) => !NEVER_MORE.has(id) && id !== keep
  while (used() + morePx > room) {
    // The fullest group that still has an item that may go.
    const order = [...BAR_GROUPS].sort((a, b) => sum(shown[b]) - sum(shown[a]))
    let moved = false
    for (const g of order) {
      const list = shown[g]
      // Inner end: the last of Left and Center, the first of Right.
      const pick = g === 'right' ? list.find(movable) : [...list].reverse().find(movable)
      if (pick === undefined) continue
      shown[g] = list.filter(id => id !== pick)
      moved = true
      break
    }
    if (!moved) break
  }
  return done(BAR_GROUPS.some(g => shown[g].length < groups[g].length))
}

const SPLIT_EVENT = 'mc:bar-split-changed'
const EMPTY_SPLIT: Record<BarGroup, string[]> = { left: [], center: [], right: [] }
const splits: Record<BarZone, Record<BarGroup, string[]>> = { top: EMPTY_SPLIT, bottom: EMPTY_SPLIT }

/** The real bar reports which items it put behind More. */
export function setBarMore(zone: BarZone, more: Record<BarGroup, string[]>): void {
  const was = splits[zone]
  if (BAR_GROUPS.every(g => was[g].join() === more[g].join())) return
  splits[zone] = more
  window.dispatchEvent(new Event(SPLIT_EVENT))
}
/** A bar that is no longer drawn has nothing behind More. */
export function clearBarMore(zone: BarZone): void { setBarMore(zone, EMPTY_SPLIT) }

/** Which items each group of a bar keeps behind More, kept current. */
export function useBarMore(zone: BarZone): Record<BarGroup, string[]> {
  const [m, setM] = useState(() => splits[zone])
  useEffect(() => {
    const sync = () => setM(splits[zone])
    window.addEventListener(SPLIT_EVENT, sync)
    sync()
    return () => window.removeEventListener(SPLIT_EVENT, sync)
  }, [zone])
  return m
}

/** The real bar's drop spot at client-x `x` (BarGrid, barGridView.tsx). */
export function barSpotAt(zone: BarZone, x: number, dragId: string | null): { group: BarGroup; index: number } | null {
  return groupSpotIn(document.querySelector(`[data-bar-grid="${zone}"]`), x, dragId, 'data-bar-item')
}
