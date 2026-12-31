/**
 * The sidebar's row grid (design exploration), the vertical twin of the bars'
 * cell grid (lib/barGrid.ts). The sidebar below the logo is a column of equal
 * rows. Every item (pages, apps, Mates, sessions, widgets, and the titles of
 * groups the user made) sits at a row and stays there, gaps included, so
 * "You" can sit at the very bottom with empty rows above it. Dropping onto a
 * taken row pushes the items there up or down, as far as they must.
 *
 * Group membership follows the column: a row belongs to the group whose title
 * is the nearest one above it (or the untitled first group). The rail layout
 * (lib/railLayout.ts) still records the groups and their order, so the phone,
 * which keeps its plain list, and every other reader see the same arrangement.
 */
import { useEffect, useState } from 'react'

import { safeGetItem, safeRemoveItem, safeSetItem } from '../utils/safeStorage'
import { normalize } from './barGrid'
import { APPS_GROUP_ID, FALLBACK_GROUP_ID, applyVisibleOrder, fitsSection, isDemoApp, isUserSection, readRailLayout, writeRailLayout, type RailGroup } from './railLayout'
import { NOTIFY_ITEM, PROFILE_ITEM, SAMPLE_EXTRA_APPS, STATUS_ITEM, isWindowToggle, readShellPlacement } from './shellLayout'
import { isAppNavId } from '../appNotificationBadges'

const KEY = 'mc-sidebar-rows'
const EVENT = 'mc:sidebar-rows-changed'

type Rows = Record<string, number>

export function readSidebarRows(): Rows {
  try {
    const v = JSON.parse(safeGetItem(KEY) ?? '{}') as Record<string, unknown>
    return Object.fromEntries(Object.entries(v).filter(([, r]) => typeof r === 'number' && Number.isFinite(r) && r >= 0)) as Rows
  } catch {
    return {}
  }
}

function writeSidebarRows(m: Rows): void {
  safeSetItem(KEY, JSON.stringify(m))
  window.dispatchEvent(new Event(EVENT))
}

/** Checkpoint 98: a bare sidebar (pickedTemplate.ts) holds only its items,
 *  from the top: rows 0, 1, 2... in their order, group titles after them
 *  (they are not drawn). Writes only when something moves; true if it did. */
export function packSidebarRows(ids: readonly string[], n: number): boolean {
  const stored = readSidebarRows()
  const at = resolveColumn(ids, stored, n)
  // A window toggle given a row of its own (New session, checkpoint 102) packs with the rest.
  const order = [...ids].filter(id => !FOOT.has(id) && (!isWindowToggle(id) || id in stored)).sort((a, b) => (isHeaderId(a) ? 1 : 0) - (isHeaderId(b) ? 1 : 0) || at[a] - at[b])
  const next = { ...stored }
  let moved = false
  order.forEach((id, i) => { if (at[id] !== i || stored[id] !== i) { next[id] = i; moved = moved || at[id] !== i } })
  if (moved) writeSidebarRows(next)
  return moved
}

export function useSidebarRows(): Rows {
  const [m, setM] = useState(readSidebarRows)
  useEffect(() => {
    const sync = () => setM(readSidebarRows())
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return m
}

export function clearSidebarRows(): void {
  safeRemoveItem(KEY)
  window.dispatchEvent(new Event(EVENT))
}

/** How many rows fit, as last measured on screen. */
let rowCount = 16
export function setSidebarRowCount(n: number): void { rowCount = Math.max(1, n) }
export function readSidebarRowCount(): number { return rowCount }

/** Items with no stored row start at the bottom: status and "You", where the
 *  sidebar's account area always was. Everything else packs from the top. */
const FOOT = new Set<string>([STATUS_ITEM, NOTIFY_ITEM, PROFILE_ITEM])
const one = () => 1
/** Whether an item keeps to the column's foot (status, the bell, "You"). */
export const isFootItem = (id: string) => FOOT.has(id)

/* ── Apps stay above the sidebar's foot (checkpoint 59, note 28) ── */

/** An item of the sidebar's Apps group: Discover, Library, Task Runner, the
 *  sample pinned apps and installed apps. */
export const isSidebarApp = (id: string) =>
  isAppNavId(id) || isDemoApp(id) || (SAMPLE_EXTRA_APPS as readonly string[]).includes(id) || id === 'apps' || id === 'apps-library' || id === 'projects'

/** Checkpoint 121: rows a user section would not take (built-in pages),
 *  dropped inside one and put back above it; the sidebar says why. */
export const SECTION_REFUSED_EVENT = 'mc:section-refused'
/** The sidebar's foot: the tool rows (the terminal) and the foot rows ("You"). */
export const isSidebarFoot = (id: string) => isFootItem(id) || readShellPlacement().side.includes(id)
/**
 * Whether `id` may not land at `index` of the sidebar's order `order` (the
 * other items, top to bottom, without `id`): an app below the foot's first
 * row (Terminal, then "You"). Every option asks this while dragging, so the
 * spot shows no landing line and the not-allowed pointer.
 */
export function appBlockedAt(id: string, order: readonly string[], index: number): boolean {
  if (!isSidebarApp(id)) return false
  const foot = order.findIndex(isSidebarFoot)
  return foot >= 0 && index > foot
}

/** The row each item is drawn at. `ids` in list order. */
export function resolveColumn(ids: readonly string[], rows: Rows, n: number): Rows {
  const want: Rows = {}
  let next = 0
  for (const id of ids) if (id in rows) next = Math.max(next, rows[id] + 1)
  for (const id of ids) {
    if (id in rows) want[id] = rows[id]
    // A window toggle (the terminal) drawn in the column keeps to the foot too.
    else if (FOOT.has(id) || isWindowToggle(id)) want[id] = Number.MAX_SAFE_INTEGER
    else want[id] = next++
  }
  return normalize(ids, want, one, Math.max(n, ids.length))
}

/** Put `id` at `row`, pushing the items there up or down. */
export function pushAsideInColumn(ids: readonly string[], rows: Rows, n: number, id: string, row: number): Rows {
  const others = ids.filter(x => x !== id)
  const size = Math.max(n, ids.length)
  const now = resolveColumn(others, rows, n)
  const r = Math.max(0, Math.min(row, size - 1))
  // Try with the row it lands on moving down; if the bottom is full and that
  // would shift the dropped item itself, move that row up instead.
  const attempt = (upToo: boolean) => {
    const up = others.filter(x => (upToo ? now[x] <= r : now[x] < r)).sort((a, b) => now[b] - now[a])
    const down = others.filter(x => !(upToo ? now[x] <= r : now[x] < r)).sort((a, b) => now[a] - now[b])
    const want: Rows = { [id]: r }
    let limit = r
    for (const x of up) { want[x] = Math.min(now[x], limit - 1); limit = want[x] }
    limit = r + 1
    for (const x of down) { want[x] = Math.max(now[x], limit); limit = want[x] + 1 }
    return normalize([...up.reverse(), id, ...down], want, one, size)
  }
  const first = attempt(false)
  return first[id] === r ? first : attempt(true)
}

/** Drop `id` at `row` and save every item's row, so the column stays as it looks. */
export function placeInSidebar(ids: readonly string[], id: string, row: number): Rows {
  const all = ids.includes(id) ? ids : [...ids, id]
  // The foot rows ("You", status, the bell) keep following the column's end
  // unless they are the one dropped, so a drop elsewhere never pins "You"
  // above the terminal row (default foot: Terminal, then You).
  const placed = pushAsideInColumn(all, readSidebarRows(), rowCount, id, row)
  for (const x of Object.keys(placed)) if (x !== id && FOOT.has(x) && !(x in readSidebarRows())) delete placed[x]
  const out = { ...readSidebarRows(), ...placed }
  writeSidebarRows(out)
  return out
}

/**
 * Checkpoint 69 (note 79): items left the column (`gone`, from the previous
 * list `before`). The rows directly under each one move up a row, as a list
 * closes up, so its row leaves no hole. Only the run of rows touching the
 * hole moves: a gap the person made on purpose (an empty row above "You",
 * say) stays. Writes the new rows; returns whether anything moved.
 */
export function closeSidebarHoles(before: readonly string[], gone: readonly string[]): boolean {
  if (gone.length === 0) return false
  const stored = { ...readSidebarRows() }
  const at = resolveColumn(before, stored, rowCount)
  let now = before.filter(id => !gone.includes(id))
  let moved = false
  // Highest hole first, so the rows of a lower hole are read before they move.
  for (const g of [...gone].filter(id => id in at).sort((a, b) => at[b] - at[a])) {
    let row = at[g] + 1
    const byRow = new Map(now.map(id => [at[id], id]))
    while (byRow.has(row)) {
      const id = byRow.get(row)!
      // Foot rows follow the column's end by themselves unless pinned.
      if (id in stored) { stored[id] = row - 1; moved = true }
      at[id] = row - 1
      row++
    }
    delete stored[g]
    now = now.filter(id => id !== g)
  }
  if (moved || gone.some(id => id in readSidebarRows())) writeSidebarRows(stored)
  return moved
}

/* ── Light editing outside Edit layout (checkpoint 70, notes 62-66) ──
 * Outside Edit layout the sidebar behaves as a list: a row is put between two
 * rows, its old row closes up, and the rows from its new row down move down
 * one. Gaps the person left elsewhere stay. Section titles (note 67), the foot
 * ("You", status) and the tool rows (Terminal) never move this way. */

/** Whether a sidebar row moves outside Edit layout. */
export const isLightMovable = (id: string) => !isHeaderId(id) && !isSidebarFoot(id) && !isWindowToggle(id)

/** The rows a light move works among, top to bottom: section titles included
 *  (as places to drop under), the foot and tool rows left out. */
export function lightOrder(groups: readonly RailGroup[]): string[] {
  return columnOrder(columnIdsOf(groups)).filter(id => !isSidebarFoot(id))
}

/** Put `id` just below `after` (null: the very top). `id` may be new to the
 *  sidebar (from the Sessions list or the Bots page): the caller has already
 *  added it to the rail layout. Returns whether anything changed. */
export function moveInSidebarList(groups: readonly RailGroup[], id: string, after: string | null): boolean {
  if (after === id) return false
  const ids = columnIdsOf(groups)
  const inside = ids.includes(id)
  if (inside && (lightOrder(groups)[lightOrder(groups).indexOf(id) - 1] ?? null) === after) return false
  const stored = readSidebarRows()
  const drawn = resolveColumn(ids, stored, rowCount)
  // Every row's drawn row, except the foot rows that follow the column's end.
  const pos: Rows = {}
  for (const x of ids) if (x !== id && (!FOOT.has(x) || x in stored)) pos[x] = drawn[x]
  const at = (p: Rows) => new Map(Object.entries(p).map(([x, r]) => [r, x]))
  if (inside) {
    // Its old row closes up (note 79's rule).
    const m = at(pos)
    for (let r = drawn[id] + 1; m.has(r); r++) pos[m.get(r)!] = r - 1
  }
  if (after !== null && !(after in pos)) return false
  const target = after === null ? 0 : pos[after] + 1
  const m = at(pos)
  const run: string[] = []
  for (let r = target; m.has(r); r++) run.push(m.get(r)!)
  for (const x of run) pos[x] += 1
  pos[id] = target
  const out = { ...stored, ...pos }
  writeSidebarRows(out)
  commitColumn(groups, inside ? ids : [...ids, id], out)
  return true
}

/** The row a light move would put `id` under for one step up (-1) or down
 *  (+1), or `undefined` when it cannot step. */
function lightStepAfter(groups: readonly RailGroup[], id: string, delta: -1 | 1): string | null | undefined {
  const order = lightOrder(groups)
  const i = order.indexOf(id)
  if (i < 0 || !isLightMovable(id)) return undefined
  if (delta < 0) return i === 0 ? undefined : order[i - 2] ?? null
  return i >= order.length - 1 ? undefined : order[i + 1]
}
export const canLightStep = (groups: readonly RailGroup[], id: string, delta: -1 | 1) => lightStepAfter(groups, id, delta) !== undefined
/** Move `id` one row up or down the list (Move up / Move down, ⌘/Ctrl+Shift+↑/↓). */
export function lightStep(groups: readonly RailGroup[], id: string, delta: -1 | 1): boolean {
  const after = lightStepAfter(groups, id, delta)
  return after !== undefined && moveInSidebarList(groups, id, after)
}

/** Where "Move to top / bottom of section" would put `id` (the row it goes
 *  under), or `undefined` when it is there already. Its section is the group
 *  it belongs to now. */
function sectionEndAfter(groups: readonly RailGroup[], id: string, end: 'top' | 'bottom'): string | null | undefined {
  if (!isLightMovable(id)) return undefined
  const g = groups.find(x => x.items.includes(id))
  if (!g) return undefined
  const order = lightOrder(groups)
  const mine = order.filter(x => x !== id && g.items.includes(x))
  const head = hasHeader(g) ? headerId(g.id) : null
  // The untitled first group starts above the first title, at the very top.
  const after = end === 'top' ? head : mine[mine.length - 1] ?? head
  const now = order[order.indexOf(id) - 1] ?? null
  return now === after ? undefined : after
}
export const canMoveToSectionEnd = (groups: readonly RailGroup[], id: string, end: 'top' | 'bottom') => sectionEndAfter(groups, id, end) !== undefined
export function moveToSectionEnd(groups: readonly RailGroup[], id: string, end: 'top' | 'bottom'): boolean {
  const after = sectionEndAfter(groups, id, end)
  return after !== undefined && moveInSidebarList(groups, id, after)
}

/** The ids in the order the column draws them, top to bottom. */
export function columnOrder(ids: readonly string[], rows: Rows = readSidebarRows(), n = rowCount): string[] {
  const at = resolveColumn(ids, rows, n)
  return [...ids].sort((a, b) => at[a] - at[b])
}

/* ── Groups, read off the column ── */

/** Column id of a group's title. Prefixed so it can never equal a nav id. */
export const HEADER_PREFIX = 'rail-group:'
export const headerId = (groupId: string) => HEADER_PREFIX + groupId
export const isHeaderId = (id: string) => id.startsWith(HEADER_PREFIX)

/** Whether a group shows a title row: the base list, untitled, has none. */
export const hasHeader = (g: RailGroup) => !(g.id === FALLBACK_GROUP_ID && !g.title)

/** Every id the column draws, in list order: each group's title, then its rows. */
export function columnIdsOf(groups: readonly RailGroup[]): string[] {
  return groups.flatMap(g => [...(hasHeader(g) ? [headerId(g.id)] : []), ...g.items])
}

/**
 * Rebuild groups from a flat top-to-bottom order: each title opens its group,
 * and a row above the first title joins the first group. Group order follows
 * the titles' order.
 */
export function regroupFlat(flat: readonly string[], groups: readonly RailGroup[]): RailGroup[] {
  const order = [...groups]
  const titled = flat.filter(isHeaderId).map(h => groups.find(g => headerId(g.id) === h)).filter((g): g is RailGroup => !!g)
  // Untitled groups keep their place at the front; titled ones follow their titles.
  const sorted = [...order.filter(g => !hasHeader(g)), ...titled, ...order.filter(g => hasHeader(g) && !titled.includes(g))]
  const out: RailGroup[] = sorted.map(g => ({ ...g, items: [] }))
  let current = -1
  const orphans: string[] = []
  for (const id of flat) {
    if (isHeaderId(id)) { current = out.findIndex(g => headerId(g.id) === id); continue }
    if (current < 0) orphans.push(id)
    else out[current].items.push(id)
  }
  if (out.length) out[0].items.unshift(...orphans)
  return out
}

/** Save the column's current order as the rail layout's groups.
 *  Checkpoint 114: a user section holds pinned sessions and bots only. A
 *  built-in row that lands inside one is put just above that section's title
 *  instead, so it stays in the list above it (no source for the spot). */
export function commitColumn(groups: readonly RailGroup[], ids: readonly string[], rows: Rows = readSidebarRows()): void {
  let next = regroupFlat(columnOrder(ids, rows), groups)
  for (let pass = 0; pass < 4; pass++) {
    const bad = next.flatMap(g => (isUserSection(g.id) ? g.items.filter(id => !fitsSection(id) && !isSidebarFoot(id) && !isWindowToggle(id)).map(id => [id, g.id] as const) : []))
    if (bad.length === 0) break
    // Checkpoint 121: never put a row back with no word; the sidebar says why.
    if (pass === 0 && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<string[]>(SECTION_REFUSED_EVENT, { detail: bad.map(([id]) => id) }))
    const stored = readSidebarRows()
    let cur: Rows = { ...stored, ...rows }
    for (const [id, gid] of bad) {
      const head = resolveColumn(ids, cur, rowCount)[headerId(gid)]
      if (head === undefined) continue
      const placed = pushAsideInColumn(ids, cur, rowCount, id, head)
      for (const x of Object.keys(placed)) if (x !== id && FOOT.has(x) && !(x in stored)) delete placed[x]
      cur = { ...cur, ...placed }
    }
    writeSidebarRows(cur)
    rows = cur
    next = regroupFlat(columnOrder(ids, rows), groups)
  }
  writeRailLayout(applyVisibleOrder(readRailLayout(), next))
}

/* ── Checkpoint 120 (Muna): user sections move as a whole ──
   A titled group's block is its title row and its rows (foot and tool rows,
   which follow the column's end, left out). A user section swaps places with
   the titled block next to it (another section, or Apps); the untitled main
   list always stays first. Its rows go with it, gaps inside kept. */
interface Block { id: string; start: number; end: number; ids: string[] }
function titledBlocks(groups: readonly RailGroup[]): Block[] {
  const ids = columnIdsOf(groups)
  const at = resolveColumn(ids, readSidebarRows(), rowCount)
  const out: Block[] = []
  for (const g of groups) {
    if (!hasHeader(g)) continue
    const mine = [headerId(g.id), ...g.items.filter(x => !FOOT.has(x) && !isWindowToggle(x) && (at[x] ?? Number.MAX_SAFE_INTEGER) < Number.MAX_SAFE_INTEGER)]
    const rows = mine.map(x => at[x]).filter(r => r !== undefined)
    if (!rows.length) continue
    out.push({ id: g.id, start: Math.min(...rows), end: Math.max(...rows), ids: mine })
  }
  return out.sort((a, b) => a.start - b.start)
}
/** Whether user section `groupId` can move one block up (-1) or down (+1). */
export function canMoveSection(groups: readonly RailGroup[], groupId: string, delta: -1 | 1): boolean {
  // Checkpoint 121: the Apps heading moves the same way (owner: same menu everywhere).
  if (!isUserSection(groupId) && groupId !== APPS_GROUP_ID) return false
  const b = titledBlocks(groups)
  const i = b.findIndex(x => x.id === groupId)
  return i >= 0 && i + delta >= 0 && i + delta < b.length
}
/**
 * Checkpoint 122 (cp121 test findings 1-3): after a section change the
 * column's rows are rewritten from the groups themselves, so what is drawn
 * and what each group holds can never disagree. Before, the section moves
 * shifted stored rows by arithmetic, the rows drifted from the drawn ones, and
 * the next commit regrouped items into the wrong group (a section's items
 * drawn near Terminal, Discover gone after Move to Apps).
 *
 * Groups go top to bottom in their drawn order (untitled main list first,
 * then titled blocks by row); each title, then its rows in their drawn order,
 * `last` at its group's end. The foot rows (status, the bell, You) and the
 * tool rows (Terminal) keep following the column's end.
 * shortcut: gaps the person left between rows close up on a section change;
 * keep them if anyone misses them.
 */
export function packToGroups(groups: readonly RailGroup[], last?: string): RailGroup[] {
  const order = columnOrder(columnIdsOf(groups))
  const rank = new Map(order.map((id, i) => [id, i]))
  const byRow = (a: string, b: string) => (a === last ? 1 : b === last ? -1 : (rank.get(a) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b) ?? Number.MAX_SAFE_INTEGER))
  const out = groups.map(g => ({ ...g, items: [...g.items].sort(byRow) }))
  const rows: Rows = {}
  let r = 0
  for (const g of out) {
    if (hasHeader(g)) rows[headerId(g.id)] = r++
    for (const id of g.items) if (!FOOT.has(id) && !isWindowToggle(id)) rows[id] = r++
  }
  writeSidebarRows(rows)
  writeRailLayout(applyVisibleOrder(readRailLayout(), out))
  return out
}

/** Checkpoint 121/123: the user section a drawn row falls in (below its
 *  title, at or above the next title), from the rows as drawn (`at`). */
export function userSectionAtRow(groups: readonly RailGroup[], at: Readonly<Rows>, row: number): string | null {
  const titled = groups.filter(hasHeader).map(g => ({ id: g.id, row: at[headerId(g.id)] })).filter(x => x.row !== undefined).sort((a, b) => a.row - b.row)
  const i = titled.findIndex((x, j) => x.row < row && (j === titled.length - 1 || titled[j + 1].row >= row))
  return i >= 0 && isUserSection(titled[i].id) ? titled[i].id : null
}

/** Checkpoint 123 (cp122 test): the last built-in page as drawn; production
 *  draws the starred Bots right after it, so no page sits under that list. */
export const BUILTIN_PAGE_IDS = ['chat', 'members', 'schedule', 'artifacts'] as const
export function lastPageRow(layout: { groups: readonly RailGroup[]; hidden: readonly string[] }): string | null {
  const pages = columnOrder(columnIdsOf(layout.groups)).filter(id => (BUILTIN_PAGE_IDS as readonly string[]).includes(id) && !layout.hidden.includes(id))
  return pages[pages.length - 1] ?? null
}

/** The groups in drawn order: the untitled ones first, then titled blocks by row. */
function drawnGroupOrder(groups: readonly RailGroup[]): RailGroup[] {
  const blocks = titledBlocks(groups).map(b => b.id)
  return [...groups.filter(g => !hasHeader(g)), ...blocks.map(id => groups.find(g => g.id === id)!), ...groups.filter(g => hasHeader(g) && !blocks.includes(g.id))]
}

/** Swap section `groupId` with the titled block above (-1) or below (+1); its
 *  items go with it. */
export function moveSection(groups: readonly RailGroup[], groupId: string, delta: -1 | 1): boolean {
  if (!canMoveSection(groups, groupId, delta)) return false
  const order = drawnGroupOrder(groups)
  const i = order.findIndex(g => g.id === groupId)
  const j = i + delta
  if (j < 0 || j >= order.length || !hasHeader(order[j])) return false
  ;[order[i], order[j]] = [order[j], order[i]]
  packToGroups(order)
  return true
}
/** Edit mode's drop of a user section's title at `row`: it moves block by
 *  block toward the row, so its rows come along. */
export function moveSectionToward(groups: readonly RailGroup[], groupId: string, row: number): boolean {
  let moved = false
  for (let n = 0; n < 20; n++) {
    const b = titledBlocks(readGroupsLike(groups))
    const i = b.findIndex(x => x.id === groupId)
    if (i < 0) break
    const up = i > 0 && row <= b[i - 1].start
    const down = i < b.length - 1 && row >= b[i + 1].end
    if (!up && !down) break
    if (!moveSection(readGroupsLike(groups), groupId, up ? -1 : 1)) break
    moved = true
  }
  return moved
}
/** The groups as stored now, in `groups`' visible shape (ids and items). */
function readGroupsLike(groups: readonly RailGroup[]): RailGroup[] {
  const stored = readRailLayout().groups
  const vis = new Set(groups.flatMap(g => g.items))
  return stored.filter(g => groups.some(x => x.id === g.id)).map(g => ({ ...g, items: g.items.filter(x => vis.has(x)) }))
}

/** Checkpoint 114: put `id` (a pinned session or bot) at the end of section
 *  `sectionId`, or at the end of the main list for `null`, by its row: the
 *  column decides membership. */
export function moveToSection(groups: readonly RailGroup[], id: string, sectionId: string | null): void {
  const target = sectionId ?? FALLBACK_GROUP_ID
  if (!groups.some(x => x.id === target)) return
  // Checkpoint 122: by the groups, not by a row (see packToGroups). The item
  // joins its new group's end, before the foot rows.
  const next = drawnGroupOrder(groups).map(g => ({ ...g, items: g.items.filter(x => x !== id) }))
  next.find(g => g.id === target)!.items.push(id)
  packToGroups(next, id)
}

/** Checkpoint 114: a new section's title goes just above Apps (or last);
 *  `groups` already lists it there (railLayout.ts addSection). Checkpoint
 *  122: rows rewritten from the groups. */
export function placeSectionTitle(groups: readonly RailGroup[], sectionId: string): void {
  const drawn = drawnGroupOrder(groups.filter(g => g.id !== sectionId))
  const section = groups.find(g => g.id === sectionId)
  if (!section) return
  const apps = drawn.findIndex(g => g.id === APPS_GROUP_ID)
  drawn.splice(apps < 0 ? drawn.length : apps, 0, section)
  packToGroups(drawn)
}

/** Move a column row one step up (-1) or down (+1), pushing a neighbour aside.
 *  The keyboard path for the column (WCAG 2.5.7). */
export function shiftInSidebar(groups: readonly RailGroup[], id: string, delta: -1 | 1): boolean {
  const ids = columnIdsOf(groups)
  if (!ids.includes(id)) return false
  const all = resolveColumn(ids, readSidebarRows(), rowCount)
  const at = all[id]
  const row = at + delta
  if (row < 0 || row >= Math.max(rowCount, ids.length)) return false
  // One step swaps places with the row's item, so only those two move.
  // (Pushing it aside instead shoved every row below along as a block.)
  const there = ids.find(x => x !== id && all[x] === row)
  // Keep every row where it is drawn now, except the footer rows (You, the
  // status row), which follow the column's end rather than a stored row.
  const drawn = Object.fromEntries(Object.entries(all).filter(([x, r]) => !FOOT.has(x) && r < Number.MAX_SAFE_INTEGER))
  const out = { ...readSidebarRows(), ...drawn, [id]: row, ...(there ? { [there]: at } : {}) }
  writeSidebarRows(out)
  commitColumn(groups, ids, out)
  return true
}

/** Whether a column row can move one step. */
export function canShiftInSidebar(groups: readonly RailGroup[], id: string, delta: -1 | 1): boolean {
  const ids = columnIdsOf(groups)
  if (!ids.includes(id)) return false
  const row = resolveColumn(ids, readSidebarRows(), rowCount)[id] + delta
  return row >= 0 && row < Math.max(rowCount, ids.length)
}

/** The row next to `id` in the column's drawn order, for a list of the
 *  column's items (options 2 and 3): titles skipped, and a foot row ("You")
 *  only beside another foot row, as the lists keep the foot rows last. */
function listNeighbour(groups: readonly RailGroup[], id: string, delta: -1 | 1): string | null {
  const ids = columnIdsOf(groups)
  if (!ids.includes(id) || isHeaderId(id)) return null
  const foot = FOOT.has(id)
  const order = columnOrder(ids).filter(x => !isHeaderId(x) && FOOT.has(x) === foot)
  const next = order[order.indexOf(id) + delta] ?? null
  // Note 28 by keyboard: an app never steps past Terminal or "You".
  return next && delta > 0 && isSidebarApp(id) && isSidebarFoot(next) ? null : next
}

/**
 * Note 28 by keyboard, option 1 (rows with gaps): whether stepping app `id`
 * one row down would put it at or below the foot's top row (Terminal, then
 * "You"), as the column draws them. The same rule the drag uses.
 */
export function appStepBlocked(groups: readonly RailGroup[], id: string, delta: -1 | 1): boolean {
  if (delta < 0 || !isSidebarApp(id)) return false
  const ids = columnIdsOf(groups)
  if (!ids.includes(id)) return false
  // Drawn as the column draws them: the tool rows just above the foot rows.
  const tools = readShellPlacement().side
  const footAt = ids.findIndex(isFootItem)
  const drawIds = tools.length === 0 ? ids : footAt < 0 ? [...ids, ...tools] : [...ids.slice(0, footAt), ...tools, ...ids.slice(footAt)]
  const drawn = resolveColumn(drawIds, readSidebarRows(), rowCount)
  const top = Math.min(Infinity, ...drawIds.filter(x => x !== id && isSidebarFoot(x)).map(x => drawn[x]))
  return resolveColumn(ids, readSidebarRows(), rowCount)[id] + delta >= top
}

/** Swap a column row with the next row in the list's order (gaps and titles
 *  skipped), so every press shows a move (checkpoint 57). */
export function swapInSidebar(groups: readonly RailGroup[], id: string, delta: -1 | 1): boolean {
  const x = listNeighbour(groups, id, delta)
  if (!x) return false
  const ids = columnIdsOf(groups)
  const all = resolveColumn(ids, readSidebarRows(), rowCount)
  const drawn = Object.fromEntries(Object.entries(all).filter(([y, r]) => !FOOT.has(y) && r < Number.MAX_SAFE_INTEGER))
  const out = { ...readSidebarRows(), ...drawn, [id]: all[x], [x]: all[id] }
  writeSidebarRows(out)
  commitColumn(groups, ids, out)
  return true
}

export function canSwapInSidebar(groups: readonly RailGroup[], id: string, delta: -1 | 1): boolean {
  return listNeighbour(groups, id, delta) !== null
}

/** The row nearest `row` that no other item holds, for putting a removed
 *  item back (Undo). `row` itself when every row is taken. */
export function freeRowNear(groups: readonly RailGroup[], id: string, row: number): number {
  const others = columnIdsOf(groups).filter(x => x !== id)
  const size = Math.max(rowCount, others.length + 1)
  const taken = new Set(Object.values(resolveColumn(others, readSidebarRows(), rowCount)))
  const free = (r: number) => r >= 0 && r < size && !taken.has(r)
  for (let d = 0; d <= size; d++) {
    if (free(row - d)) return row - d
    if (free(row + d)) return row + d
  }
  return row
}
