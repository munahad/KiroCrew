/**
 * Keyboard and menu paths for moving shell items while editing the layout
 * (design exploration). Every move a drag can make has one here too, so no
 * move needs a pointer (WCAG 2.1.1 Keyboard, 2.5.7 Dragging Movements).
 *
 * Pick up and move, the pattern of GitHub's project boards and dnd-kit:
 *  - Tab reaches each item in the top bar, the sidebar and the bottom bar.
 *  - Space or Enter picks it up; arrow keys move it one cell (bars) or one
 *    row (sidebar). Past an area's edge it moves into the next area: Down
 *    from the top bar or Up from the bottom bar into the sidebar; Up from the
 *    sidebar's first row into the top bar, Down from its last into the
 *    bottom bar.
 *  - Space or Enter drops it; Escape puts everything back as it was.
 *  - Delete or Backspace removes it (Not shown).
 * Every step is read out (4.1.3), and focus follows the item across areas.
 *
 * The item menu (right-click, Shift+F10 or the Menu key) offers the same
 * moves by name, plus Icon only / Icon and label in a bar, and Remove. In
 * option 1 (on the window) each item also shows step arrows and a "⋯" More
 * button on hover or keyboard focus; the "⋯" opens the same menu.
 *
 * Option 2 (edit panel) edits only in its list: there the window is locked,
 * so none of this applies to items on the window (`useCanvasEditing`).
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, GripVertical, MoreHorizontal } from 'lucide-react'

import { OverlayPortal } from '../../components/overlayRoot'
import { useIsMobile } from '../../hooks/useIsMobile'
import { i18nT } from '../../i18n/t'
import { editsOnWindow, useEditOption } from '../../lib/editOption'
import { setItemStyle, useItemStyle } from '../../lib/barGrid'
import { ADD_GROUP, BAR_GROUPS, canStepInBar, groupOf, placeInGroup, stepInBar, takeGroupCrossing, type BarGroup } from '../../lib/barGroups'
import { APPS_GROUP_ID, fitsSection, insertPin, isDemoApp, isEntityPin, isUserSection, readRailLayout, type RailGroup, updateRail } from '../../lib/railLayout'
import { isSectionHead, moveItemToSection, newSection, sectionActions } from '../nav/sections'
import { groupTitle, sectionIcon } from '../nav/railCustomize'
import {
  CREW_BOARD_ITEM, NEW_BOT_ITEM, FEATURE2_ITEM, LOGO_ITEM, SEARCH_ITEM, announceLayout, canRemove, isSampleExtra, isWidgetItem, isWindowToggle, moveItem, moveWithinBar, placesOf, readShellPlacement, removeFromBars,
  setSearchStyle, setSidebarMembership, useLayoutEditing, useSearchStyle, zoneOf, type ShellZone,
} from '../../lib/shellLayout'
import { HEADER_PREFIX, appStepBlocked, canShiftInSidebar, canSwapInSidebar, columnIdsOf, commitColumn, isHeaderId, swapInSidebar, placeInSidebar, readSidebarRowCount, readSidebarRows, resolveColumn, shiftInSidebar } from '../../lib/sidebarGrid'
import { zoneLabel } from './barItems'
import { offersStyle } from './barStyleChooser'
import { hideFromCanvas, noteMoved, restoreLayout, snapshotLayout, trackMove, type LayoutSnapshot } from './dragOnlyEdit'

/* ── The sidebar's groups, as last drawn (the column registers them) ── */

let sidebarGroups: readonly RailGroup[] | null = []
export function registerSidebarGroups(groups: readonly RailGroup[]): void { sidebarGroups = groups }
/** Checkpoint 99 (cp98 test F1): the sidebar stopped drawing (an "All in"
 *  template hid it again after Undo or Remove). Its last groups are stale
 *  then: they still held the item that left, so Add skipped it and the next
 *  add wrote it back. Read from the stores until a sidebar draws again. */
export function forgetSidebarGroups(): void { sidebarGroups = null }
export function readSidebarGroups(): readonly RailGroup[] {
  if (sidebarGroups) return sidebarGroups
  const rail = readRailLayout()
  const placement = readShellPlacement()
  return rail.groups.map(g => ({ ...g, items: g.items.filter(id => !rail.hidden.includes(id) && zoneOf(id, placement, true) === 'sidebar') }))
}

/** True while items on the window can be edited: edit mode is on, and the
 *  option shown is not 2 (edit panel), whose window is locked behind its list. */
export function useCanvasEditing(): boolean {
  const editing = useLayoutEditing()
  const option = useEditOption()
  return editing && option !== 'panel'
}

/* ── The held item ── */

/** `spot`: where it was when picked up, for Undo once it is dropped (note 18). */
interface Held { id: string; label: string; before: LayoutSnapshot; spot: ItemSpot | null }
const HELD_EVENT = 'mc:layout-held-changed'
let held: Held | null = null

function setHeld(h: Held | null): void {
  held = h
  window.dispatchEvent(new Event(HELD_EVENT))
}
export function readHeldItem(): string | null { return held?.id ?? null }
export function useHeldItem(): string | null {
  const [id, setId] = useState(readHeldItem)
  useEffect(() => {
    const sync = () => setId(readHeldItem())
    window.addEventListener(HELD_EVENT, sync)
    return () => window.removeEventListener(HELD_EVENT, sync)
  }, [])
  return id
}

/** Keep keyboard focus on an item after it moved, wherever it is drawn now. */
function refocus(id: string): void {
  const find = () => document.querySelector<HTMLElement>(`[data-layout-item="${CSS.escape(id)}"]`)
  requestAnimationFrame(() => requestAnimationFrame(() => find()?.focus()))
}

/* ── Moves ── */

/** A spot in a bar: a group and the index in its order. */
export interface GroupSpot { group: BarGroup; index: number }

/** Move `id` into `zone`: at its start, its end, a sidebar row, or a bar
 *  group spot. A bar's end is the end of the group "+" adds to (note 2b);
 *  its start, the start of Left. */
export function moveInto(id: string, zone: ShellZone, at: 'start' | 'end' | number | GroupSpot): void {
  if (zone === 'top' || zone === 'bottom') {
    if (at === 'start') placeInGroup(zone, id, 'left', 0)
    else if (typeof at === 'object') placeInGroup(zone, id, at.group, at.index)
    else placeInGroup(zone, id)
    return
  }
  if (typeof at === 'object') at = 'end'
  // The logo is drawn in the sidebar's header, not as a row.
  if (id === LOGO_ITEM) { moveItem(id, 'sidebar'); return }
  if (isWindowToggle(id) || isWidgetItem(id)) moveItem(id, 'sidebar')
  else {
    removeFromBars(id)
    updateRail(l => insertPin(l, id, readSidebarGroups()[0]?.id ?? l.groups[0]?.id ?? '', null))
    setSidebarMembership(id, true)
  }
  const ids = columnIdsOf(readSidebarGroups())
  const all = ids.includes(id) ? ids : [...ids, id]
  if (isWindowToggle(id)) return
  const row = at === 'start' ? 0 : at === 'end' ? readSidebarRowCount() - 1 : at
  commitColumn(readSidebarGroups(), all, placeInSidebar(all, id, row))
}

/** Where an item is now: its area, and its row (sidebar) or its index in
 *  its group (bars, `group`). */
export interface ItemSpot { zone: ShellZone; pos: number; group?: BarGroup }
export function spotOf(id: string): ItemSpot | null {
  const onSidebar = columnIdsOf(readSidebarGroups()).includes(id)
  const zone = zoneOf(id, readShellPlacement(), onSidebar)
  if (!zone) return null
  if (zone === 'top' || zone === 'bottom') { const g = groupOf(zone, id); return { zone, pos: g?.index ?? 0, group: g?.group ?? ADD_GROUP[zone] } }
  const ids = columnIdsOf(readSidebarGroups())
  return { zone, pos: ids.includes(id) ? resolveColumn(ids, readSidebarRows(), readSidebarRowCount())[id] ?? 0 : 0 }
}

/** Put one item back where it was, leaving every other change as it is.
 *  When that spot is taken now, the nearest free spot in the same area. */
export function putBack(id: string, spot: ItemSpot): void {
  if (spot.zone !== 'sidebar') { moveInto(id, spot.zone, { group: spot.group ?? ADD_GROUP[spot.zone], index: spot.pos }); return }
  // Note 79: back to its exact row, pushing the rows that closed up back down.
  moveInto(id, spot.zone, spot.pos)
}

/** One step in a direction from `zone`; returns the zone it ended in, or null.
 *  In a bar a step goes past the next item in its group, or at the group's
 *  edge into the next group (note 7), in every option. `byOrder`
 *  (a list of the items, options 2 and 3): past the next item in the list,
 *  gaps and group titles skipped, so every press shows a move, and never out
 *  of the area (checkpoint 57). `groups`: the sidebar groups that list draws. */
export function stepItem(id: string, zone: ShellZone, key: string, byOrder = false, groups: readonly RailGroup[] = readSidebarGroups()): ShellZone | null {
  if (zone === 'top' || zone === 'bottom') {
    if (key === 'ArrowLeft' || key === 'ArrowRight') return stepInBar(zone, id, key === 'ArrowLeft' ? -1 : 1) ? zone : null
    if ((zone === 'top' && key === 'ArrowDown') || (zone === 'bottom' && key === 'ArrowUp')) {
      moveInto(id, 'sidebar', zone === 'top' ? 'start' : 'end')
      return 'sidebar'
    }
    return null
  }
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null
  const delta = key === 'ArrowUp' ? -1 : 1
  // Tool rows (window toggles) move within their own list; other rows in the column.
  if (readShellPlacement().side.includes(id)) {
    if (moveWithinBar(id, delta)) return 'sidebar'
  } else if (byOrder) {
    return swapInSidebar(groups, id, delta) ? 'sidebar' : null
  } else if (appStepBlocked(readSidebarGroups(), id, delta)) {
    // Note 28: an app stops above Terminal and "You", as at an end.
    return null
  } else if (canShiftInSidebar(readSidebarGroups(), id, delta)) {
    shiftInSidebar(readSidebarGroups(), id, delta)
    return 'sidebar'
  }
  // Past the column's edge: into the bar on that side.
  if (isHeaderId(id)) return null
  const bar = delta < 0 ? 'top' : 'bottom'
  moveInto(id, bar, delta < 0 ? 'end' : 'start')
  return bar
}

/** Whether `stepItem(…, byOrder = true)` can move `id` one step in its list. */
export function canStepInList(id: string, zone: ShellZone, delta: -1 | 1, groups: readonly RailGroup[] = readSidebarGroups()): boolean {
  if (zone === 'top' || zone === 'bottom') return canStepInBar(zone, id, delta)
  const side = readShellPlacement().side
  if (side.includes(id)) { const i = side.indexOf(id); return i + delta >= 0 && i + delta < side.length }
  return canSwapInSidebar(groups, id, delta)
}

const MOVE_TO_GROUP: Record<BarGroup, string> = { left: 'nav.layout_move_to_left', center: 'nav.layout_move_to_center', right: 'nav.layout_move_to_right' }
const GROUP_NAME: Record<BarGroup, string> = { left: 'nav.layout_group_left', center: 'nav.layout_group_center', right: 'nav.layout_group_right' }

/** Note 7b: "Move to left / center / right" for the other groups of the bar
 *  an item is in (each joins that group's end). Every menu lists these. */
export function groupMoves(zone: 'top' | 'bottom', id: string, label: string): { key: string; label: string; run: () => void }[] {
  const now = groupOf(zone, id)
  if (!now) return []
  return BAR_GROUPS.filter(g => g !== now.group).map(g => ({
    key: `group-${g}`,
    label: i18nT(MOVE_TO_GROUP[g]),
    run: () => {
      placeInGroup(zone, id, g)
      announceLayout(i18nT('nav.layout_moved_group', { item: label, place: zoneLabel(zone), group: i18nT(GROUP_NAME[g]) }))
    },
  }))
}

/** Read out a move to `zone`, naming the bar group when it is a bar:
 *  "Search moved to Top bar, right". `id`: the item, to look up its group. */
export function announceMoved(label: string, zone: ShellZone, id?: string, group?: BarGroup): void {
  const g = zone === 'sidebar' ? undefined : group ?? (id ? groupOf(zone, id)?.group : undefined)
  announceLayout(g
    ? i18nT('nav.layout_moved_group', { item: label, place: zoneLabel(zone), group: i18nT(GROUP_NAME[g]) })
    : i18nT('nav.layout_moved', { item: label, place: zoneLabel(zone) }))
}

export const announceStep = (label: string, from: ShellZone, to: ShellZone, key: string) => {
  // Into a bar from the sidebar: the start of Left (bottom) or the end of the add group (top).
  if (from !== to) { announceMoved(label, to, undefined, to === 'bottom' ? 'left' : to === 'top' ? ADD_GROUP.top : undefined); return }
  // A step across a group's edge names the group it entered.
  const crossed = to === 'sidebar' ? null : takeGroupCrossing()
  if (crossed) { announceMoved(label, to, undefined, crossed.group); return }
  const k = { ArrowLeft: 'nav.layout_moved_left', ArrowRight: 'nav.layout_moved_right', ArrowUp: 'nav.layout_moved_up', ArrowDown: 'nav.layout_moved_down' }[key]
  if (k) announceLayout(i18nT(k, { item: label }))
}

/* ── The item menu ── */

/** `steps`: list Move up/down (left/right) in the menu. Off when opened from
 *  the ⋯ button, whose arrows sit beside it. */
interface MenuAt { id: string; label: string; zone: ShellZone; x: number; y: number; steps?: boolean }
const MENU_EVENT = 'mc:layout-item-menu'
let menuAt: MenuAt | null = null
function setMenu(m: MenuAt | null): void {
  menuAt = m
  window.dispatchEvent(new Event(MENU_EVENT))
}

/** Open the item menu under (or, in the bottom bar, above) an element. */
function openItemMenu(id: string, label: string, zone: ShellZone, el: HTMLElement): void {
  const r = el.getBoundingClientRect()
  // Checkpoint 122 (cp121 test 7c): the ⋯ opens the same menu as Shift+F10,
  // Move left / Move right (up / down) included.
  setMenu({ id, label, zone, x: r.left, y: zone === 'bottom' ? r.top : r.bottom })
}

/** Whether a placed item can move one step in its area (never past an edge). */
function canStepItem(id: string, zone: ShellZone, d: -1 | 1): boolean {
  if (zone === 'top' || zone === 'bottom') return canStepInBar(zone, id, d)
  const side = readShellPlacement().side
  if (side.includes(id)) { const i = side.indexOf(id); return i + d >= 0 && i + d < side.length }
  return !appStepBlocked(readSidebarGroups(), id, d) && canShiftInSidebar(readSidebarGroups(), id, d)
}

/**
 * An item's own controls in option 1 (on the window, desktop): step arrows
 * (˄˅ in the sidebar, ‹› in a bar) and a "⋯" More button that opens the item
 * menu (Move to, Icon only, Remove). They show on hover or keyboard focus of
 * the item, and are in the Tab order right after it, each with its own name.
 * Render them BESIDE the item element (a sibling inside the same `group/edit`
 * wrapper), never inside it: a button inside the item's button would be read
 * as part of it.
 *
 * Bare icons, no pill (Munahad's minimal controls), in their own space so
 * they never touch the item's icon: just outside a bar cell (below the top
 * bar's, above the bottom bar's); inside a sidebar row on its right; in a
 * collapsed sidebar, the arrows stacked on the row's left edge and "⋯" on its
 * right, either side of the centred icon.
 */
/**
 * Note 165: the bottom bar's strip sits just above its chip, over the page.
 * The bar's groups clip sideways (`overflow-x: clip`, which in practice clips
 * the strip above too) and the shell hides overflow, so the strip is placed
 * `fixed`, from the chip's box: centred on the chip, kept 4 px inside the
 * window at either end. It stays a DOM child of the chip's `group/edit`
 * wrapper, so hover, focus-within and the Tab order work as before, and its
 * bottom padding meets the chip, so the pointer can move up onto it. A
 * hidden strip lets the pointer through, so a neighbour's hidden strip (the
 * strip is wider than a chip) never takes the hover from the one showing,
 * and while the pointer is on one chip, a focused neighbour's strip hides,
 * so two strips never draw over each other.
 */
/**
 * Note 167: the strip gets a fill in the colour of the surface behind it, so
 * the sidebar's dashed edit outline stops behind it and the icons still read
 * as bare icons (no border, no pill). The strip sits at z 71, one above the
 * sidebar's dashed outline (z 70, later in the page), so the fill is drawn
 * over the line.
 *
 * Note 168: the fill is drawn ONLY where the strip is over the sidebar's
 * bottom edge, the one place the dashed outline runs behind it. It covers the
 * rows below the sidebar's body (and below the page panel, if the strip also
 * reaches over it) down to the bottom bar's top edge. Any other strip
 * (Center, Right, the far right end) has no fill at all, as in checkpoint 77,
 * so it never notches the page panel's bottom edge or its rounded corner.
 *
 * Note 169: the colour is the frame's own theme token, not a sample of the
 * page, so it can never be stale. The browser resolves the variable live:
 * --proto-frame in A · Lighter frame and A · Darker frame (chromeA.css), else
 * the shell's --bg in Current, and both follow light, dark and system mode
 * the moment they change. The rows it covers are worked out again each time
 * the strip is shown (pointerenter, focusin), after each render, on resize
 * and on a theme or band change (see useStripAbove).
 */
const FILL = 'linear-gradient(var(--proto-frame, var(--bg)), var(--proto-frame, var(--bg)))'
function fillBehind(el: HTMLElement, cell: HTMLElement) {
  const s = el.getBoundingClientRect()
  const barTop = cell.closest('[data-shell-bottom-bar]')?.getBoundingClientRect().top ?? s.bottom
  const nav = document.querySelector('nav.focus-chrome-rail')?.getBoundingClientRect()
  const overNav = !!nav && nav.width > 0 && nav.right > s.left && nav.left < s.right && nav.bottom > s.top && nav.bottom < barTop
  let from = s.top
  if (overNav) {
    from = Math.max(from, nav.bottom)
    const page = document.querySelector('[data-chrome-page]')?.getBoundingClientRect()
    if (page && page.width > 0 && page.right > s.left && page.left < s.right && page.bottom > from) from = page.bottom
  }
  const to = Math.min(s.bottom, barTop)
  const on = overNav && to > from
  const image = on ? FILL : ''
  const size = on ? `100% ${Math.round(to - from)}px` : ''
  const position = on ? `0 ${Math.round(from - s.top)}px` : ''
  if (el.style.backgroundImage !== image) el.style.backgroundImage = image
  if (el.style.backgroundSize !== size) el.style.backgroundSize = size
  if (el.style.backgroundPosition !== position) el.style.backgroundPosition = position
  if (el.style.backgroundRepeat !== 'no-repeat') el.style.backgroundRepeat = 'no-repeat'
}

/** Checkpoint 122 (cp121 test finding 4): a top bar strip, centred under its
 *  item, that would end past the window or its group's clip (overflow-x:
 *  clip on the Left and Right groups) lines up with the item's right side,
 *  or its left side at the other end. Written onto the strip's own style, as
 *  useStripAbove does, so it causes no render. */
function useStripInside(enabled: boolean) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const cell = el?.parentElement
    if (!enabled || !el || !cell) return
    const place = () => {
      const r = cell.getBoundingClientRect()
      const box = cell.closest('[data-bar-group]')?.getBoundingClientRect()
      const w = el.offsetWidth
      const maxRight = Math.min(window.innerWidth - 4, box && getComputedStyle(cell.closest('[data-bar-group]')!).overflowX === 'clip' ? box.right : Infinity)
      const minLeft = Math.max(4, box && getComputedStyle(cell.closest('[data-bar-group]')!).overflowX === 'clip' ? box.left : -Infinity)
      const mid = r.left + r.width / 2
      const side = mid + w / 2 > maxRight ? 'right' : mid - w / 2 < minLeft ? 'left' : ''
      el.style.left = side === 'right' ? 'auto' : side === 'left' ? '0px' : ''
      el.style.right = side === 'right' ? '0px' : ''
      el.style.translate = side ? 'none' : ''
    }
    place()
    cell.addEventListener('pointerenter', place)
    cell.addEventListener('focusin', place)
    window.addEventListener('resize', place)
    return () => { cell.removeEventListener('pointerenter', place); cell.removeEventListener('focusin', place); window.removeEventListener('resize', place) }
  })
  return { ref }
}

function useStripAbove(enabled: boolean) {
  const ref = useRef<HTMLSpanElement>(null)
  // Note 166: the place is written straight onto the strip's own style, never
  // into React state. Checkpoint 77 kept it in state and called setState from
  // a layout effect with no dependency list, once per bottom bar chip. In a
  // development build the three strips kept re-placing themselves at the same
  // place, pass after pass in one commit, until React stopped the page at
  // its nested update limit (error #185, thrown from that setState). Writing
  // the style re-renders nothing, so it cannot feed a render loop.
  const place = () => {
    const el = ref.current
    const cell = el?.parentElement
    if (!el || !cell) return
    const r = cell.getBoundingClientRect()
    const w = el.offsetWidth
    const left = `${Math.round(Math.max(4, Math.min(window.innerWidth - w - 4, r.left + r.width / 2 - w / 2)))}px`
    const top = `${Math.round(r.top)}px`
    if (el.style.left !== left) el.style.left = left
    if (el.style.top !== top) el.style.top = top
    fillBehind(el, cell)
  }
  // After every render on purpose: a step, a drop or a resize can move the
  // chip. It writes only the strip's own style, so it causes no render.
  useLayoutEffect(() => { if (enabled) place() })
  useEffect(() => {
    const cell = ref.current?.parentElement
    if (!enabled || !cell) return
    cell.addEventListener('pointerenter', place)
    cell.addEventListener('focusin', place)
    window.addEventListener('resize', place)
    // Note 169: a theme (data-mode / data-theme on <html>) or band look
    // (data-chrome on the shell) change re-places the strip too. The
    // observer writes only the strip's style, so it cannot loop.
    const shell = cell.closest('[data-testid="dashboard-shell"]')
    const watch = new MutationObserver(() => place())
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode', 'data-theme', 'class'] })
    if (shell) watch.observe(shell, { attributes: true, attributeFilter: ['data-chrome', 'data-chrome-no-nav', 'data-chrome-no-bottom'] })
    return () => {
      cell.removeEventListener('pointerenter', place)
      cell.removeEventListener('focusin', place)
      window.removeEventListener('resize', place)
      watch.disconnect()
    }
  }, [enabled])
  return { ref }
}

export function ItemMoreButton({ id, zone, label, narrow = false, inline = false, inRow = false, corner = false }: {
  id: string; zone: ShellZone; label: string; narrow?: boolean
  /** Checkpoint 116: laid over the item's top-right corner, taking no room
   *  (the logo in the 58px icon strip stays on the icons' column). */
  corner?: boolean
  /** Note 82: inside a More list, the controls sit in the item's own row (its
   *  right end, on the list's colour), so they never cover the next row. */
  inRow?: boolean
  /** Option 1's bars: a flex sibling inside the cell, in space kept for it. */
  inline?: boolean
}) {
  const editing = useLayoutEditing()
  const option = useEditOption()
  const phone = useIsMobile()
  const heldId = useHeldItem()
  const above = useStripAbove(editing && editsOnWindow(option) && !phone && inline && !inRow && zone === 'bottom' && !isHeaderId(id))
  const edge = useStripInside(editing && editsOnWindow(option) && !phone && inline && !inRow && zone === 'top')
  // Checkpoint 121: a section heading (the user's own, or Apps) gets the ⋯
  // too, with the section menu; other headings have no controls.
  const sectionHead = isHeaderId(id) && isSectionHead(id.slice(HEADER_PREFIX.length))
  if (!editing || !editsOnWindow(option) || phone || (isHeaderId(id) && !sectionHead)) return null
  const inBar = zone === 'top' || zone === 'bottom'
  const keys = inBar ? (['ArrowLeft', 'ArrowRight'] as const) : (['ArrowUp', 'ArrowDown'] as const)
  const icons = inBar ? [ChevronLeft, ChevronRight] : [ChevronUp, ChevronDown]
  const names = inBar ? ['nav.layout_move_left', 'nav.layout_move_right'] : ['nav.layout_move_up', 'nav.layout_move_down']
  const stop = {
    onPointerDown: (e: { stopPropagation: () => void }) => { e.stopPropagation() },
    onMouseDown: (e: { stopPropagation: () => void }) => { e.stopPropagation() },
    onDragStart: (e: { preventDefault: () => void; stopPropagation: () => void }) => { e.preventDefault(); e.stopPropagation() },
  }
  const size = narrow ? 'h-[13px] w-[14px]' : 'h-[18px] w-[18px]'
  const btn = `flex ${size} items-center justify-center rounded-md border-none bg-transparent p-0 text-muted hover:bg-text/10 hover:text-text !cursor-pointer disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`
  // Shown on hover or while focus is on the item or one of these; hidden
  // while the item is held for a keyboard move (the arrow keys move it then).
  const show = heldId === id ? 'opacity-0' : 'opacity-0 group-hover/edit:opacity-100 group-focus-within/edit:opacity-100'
  const fade = `absolute z-20 flex ${show} transition-opacity duration-100 motion-reduce:transition-none [&_*]:!cursor-pointer`
  // The logo at the sidebar's head is not a row: it has no steps there.
  // A section heading moves as a whole from its menu (Move up / Move down).
  const stepless = (id === LOGO_ITEM && zone === 'sidebar') || sectionHead
  const arrows = stepless ? [] : keys.map((k, i) => {
    const d = (i === 0 ? -1 : 1) as -1 | 1
    const Icon = icons[i]
    return (
      <button
        key={k}
        type="button"
        draggable={false}
        disabled={!canStepItem(id, zone, d)}
        aria-label={i18nT(names[i], { item: label })}
        title={i18nT(names[i], { item: label })}
        data-testid={`layout-item-step-${d < 0 ? 'earlier' : 'later'}`}
        {...stop}
        onClick={e => {
          e.preventDefault(); e.stopPropagation()
          let to: ShellZone | null = null
          trackMove(id, label, () => { to = stepItem(id, zone, k) })
          if (to) announceStep(label, zone, to, k)
          // At the new end the pressed arrow turns off and would drop focus: keep it on the item.
          if (to && !canStepItem(id, to, d)) refocus(id)
        }}
        className={btn}
      >
        <Icon size={narrow ? 11 : 12} aria-hidden="true" />
      </button>
    )
  })
  const more = (
    <button
      type="button"
      draggable={false}
      aria-haspopup="menu"
      aria-label={i18nT('nav.layout_kbd_menu', { item: label })}
      title={i18nT('nav.layout_item_more')}
      data-testid="layout-item-more"
      {...stop}
      onClick={e => { e.preventDefault(); e.stopPropagation(); openItemMenu(id, label, zone, e.currentTarget) }}
      className={btn}
    >
      <MoreHorizontal size={12} aria-hidden="true" />
    </button>
  )
  if (narrow) return (
    <>
      <span className={`${fade} left-0.5 top-1/2 -translate-y-1/2 flex-col`}>{arrows}</span>
      <span className={`${fade} right-0.5 top-1/2 -translate-y-1/2`}>{more}</span>
    </>
  )
  // Bars: just outside the cell, so a one-cell icon keeps its neighbours
  // clear. The sidebar: inside the row on its right, in the hovered row's
  // own colour, so it covers a trailing glyph (the chevron, say) cleanly.
  // Option 1's bars (note 19): handle, arrows and "⋯" in one bare strip just
  // outside the bar, under the item (above it in the bottom bar), so they
  // take no room in the bar and never cover an icon. Still each its own Tab
  // stop right after the item.
  if (inRow) return <span className={`${fade} right-1 top-1/2 -translate-y-1/2 z-10 items-center gap-0.5 rounded-md bg-bg-elevated pl-1`} data-testid="layout-item-controls">{arrows}{more}</span>
  if (corner) return <span className={`${fade} -right-1.5 -top-1.5 items-center rounded-md bg-bg-elevated`} data-testid="layout-item-controls">{more}</span>
  // Note 41: the sidebar logo keeps its in-row controls (it has its own grip).
  if (inline && !inBar) return <span className={`${fade.replace('absolute ', 'relative ')} shrink-0 items-center gap-0.5`}>{arrows}{more}</span>
  // Note 165 (replaces note 154): the bottom bar's strip sits just above
  // the chip, centred on it, mirroring the top bar's strip below its chips.
  // It takes no room in the bar, so the chips keep their after-Done spacing.
  if (inline && zone === 'bottom') return (
    <span ref={above.ref} className={`${fade.replace('absolute ', 'fixed ')} pointer-events-none group-hover/edit:pointer-events-auto group-focus-within/edit:pointer-events-auto [[data-bar-grid]:has([data-bar-item]:hover)_[data-bar-item]:not(:hover)>&]:!pointer-events-none [[data-bar-grid]:has([data-bar-item]:hover)_[data-bar-item]:not(:hover)>&]:!opacity-0 -translate-y-full pb-1 z-[71] items-center gap-0.5`} data-testid="layout-item-controls">
      <GripVertical size={12} aria-hidden="true" className="shrink-0 text-muted" />
      {arrows}{more}
    </span>
  )
  if (inline) {
    const side = 'top-full pt-1'
    return (
      // Checkpoint 99 (cp98 test F3): a hidden strip takes no clicks. In a
      // full top bar (All in top bar) the strips are wider than the icons and
      // overlap: a neighbour's invisible strip sat on top of Bots' ⋯ and took
      // the click. As the bottom bar's strip above.
      // Checkpoint 122 (cp121 test finding 4): at the bar's right end the
      // centred strip ran past the window and its group's clip, so the bell's
      // ⋯ could not be clicked; `edge` lines it up with the item's right side.
      <span ref={edge.ref} className={`${fade} ${side} pointer-events-none group-hover/edit:pointer-events-auto group-focus-within/edit:pointer-events-auto [[data-bar-grid]:has([data-bar-item]:hover)_[data-bar-item]:not(:hover)>&]:!pointer-events-none left-1/2 -translate-x-1/2 z-[70] items-center gap-0.5`} data-testid="layout-item-controls">
        <GripVertical size={12} aria-hidden="true" className="shrink-0 text-muted" />
        {arrows}{more}
      </span>
    )
  }
  const place = inBar ? (zone === 'top' ? 'right-0 top-full pt-1' : 'right-0 bottom-full pb-1') : 'right-1 top-1/2 -translate-y-1/2 rounded-md bg-bg-hover pl-1'
  return <span className={`${fade} ${place} items-center gap-0.5`}>{arrows}{more}</span>
}

/**
 * Attributes that make one placed item movable by keyboard and menu. Spread
 * on the element that holds the item in its area (a bar cell, a sidebar row).
 */
export function useLayoutItemProps(id: string, zone: ShellZone, label: string) {
  const editing = useCanvasEditing()
  const heldId = useHeldItem()
  if (!editing) return {}
  const isHeld = heldId === id

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return
    const k = e.key
    if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) {
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      setMenu({ id, label, zone, x: r.left, y: zone === 'bottom' ? r.top : r.bottom })
      return
    }
    if (k === ' ' || k === 'Enter') {
      e.preventDefault()
      if (isHeld) { const from = held!.spot; setHeld(null); noteMoved(id, label, from); announceLayout(i18nT('nav.layout_kbd_dropped', { item: label })) }
      else if (!isHeaderId(id)) { setHeld({ id, label, before: snapshotLayout(), spot: spotOf(id) }); announceLayout(i18nT('nav.layout_kbd_picked_up', { item: label })) }
      return
    }
    if (k === 'Escape' && isHeld) {
      e.preventDefault()
      restoreLayout(held!.before)
      setHeld(null)
      announceLayout(i18nT('nav.layout_kbd_cancelled', { item: label }))
      refocus(id)
      return
    }
    if ((k === 'Delete' || k === 'Backspace') && !isHeaderId(id)) {
      e.preventDefault()
      setHeld(null)
      hideFromCanvas(id, label)
      return
    }
    if (isHeld && k.startsWith('Arrow')) {
      e.preventDefault()
      const to = stepItem(id, zone, k)
      if (to) { announceStep(label, zone, to, k); refocus(id) }
    }
  }
  const onContextMenu = (e: MouseEvent<HTMLElement>) => {
    // Takes the press before the sidebar's own right-click menu sees it.
    e.preventDefault()
    e.stopPropagation()
    setMenu({ id, label, zone, x: e.clientX, y: e.clientY })
  }
  return {
    tabIndex: 0,
    role: 'button' as const,
    'aria-label': label,
    'aria-roledescription': i18nT('nav.layout_kbd_item_role'),
    'aria-describedby': 'layout-kbd-item-hint',
    'aria-pressed': isHeld,
    'data-layout-item': id,
    'data-held': isHeld ? '' : undefined,
    onKeyDown,
    onContextMenu,
  }
}

/** Drop a held item whose focus left it (a click elsewhere, Tab away). */
export function useDropHeldOnBlur(): void {
  useEffect(() => {
    const out = (e: FocusEvent) => {
      if (!held) return
      const to = e.relatedTarget as Element | null
      // Moving between areas re-mounts the item; keep holding through that.
      if (!to) return
      if (to.closest(`[data-layout-item="${CSS.escape(held.id)}"]`)) return
      // Leaving drops it where it is: a move like any other, for Undo.
      const { id, label, spot } = held
      setHeld(null)
      noteMoved(id, label, spot)
    }
    window.addEventListener('focusout', out)
    return () => window.removeEventListener('focusout', out)
  }, [])
}

/** The hint every item points to, and the item menu. Render once while editing. */
export function LayoutItemKeyboard() {
  const editing = useLayoutEditing()
  useDropHeldOnBlur()
  useEffect(() => { if (!editing) { setHeld(null); setMenu(null) } }, [editing])
  if (!editing) return null
  return (
    <>
      <span id="layout-kbd-item-hint" className="sr-only">{i18nT('nav.layout_kbd_item_hint')}</span>
      <LayoutItemMenu />
    </>
  )
}

function LayoutItemMenu() {
  const [m, setM] = useState(menuAt)
  useEffect(() => {
    const sync = () => setM(menuAt)
    window.addEventListener(MENU_EVENT, sync)
    return () => window.removeEventListener(MENU_EVENT, sync)
  }, [])
  const styleOf = useItemStyle()
  const searchStyle = useSearchStyle()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    if (!m) { setPos(null); return }
    const r = ref.current?.getBoundingClientRect()
    const w = r?.width ?? 220
    const h = r?.height ?? 240
    setPos({ left: Math.min(m.x, window.innerWidth - w - 8), top: Math.max(8, Math.min(m.y, window.innerHeight - h - 8)) })
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus())
  }, [m])
  if (!m) return null

  const close = (back = true) => { setMenu(null); if (back) refocus(m.id) }
  const inBar = m.zone === 'top' || m.zone === 'bottom'
  const items: { key: string; label: string; run: () => void; icon?: JSX.Element }[] = []
  const ARROW = { ArrowLeft: <ArrowLeft size={13} aria-hidden="true" />, ArrowRight: <ArrowRight size={13} aria-hidden="true" />, ArrowUp: <ArrowUp size={13} aria-hidden="true" />, ArrowDown: <ArrowDown size={13} aria-hidden="true" /> }
  // Checkpoint 114 (Muna): menu rows say the move only ("Move up"); the menu's
  // own name already says which item it is for.
  const dirKey = { ArrowLeft: 'nav.layout_menu_move_left', ArrowRight: 'nav.layout_menu_move_right', ArrowUp: 'nav.layout_menu_move_up', ArrowDown: 'nav.layout_menu_move_down' } as const
  const horizontal = (d: string) => d === 'ArrowLeft' || d === 'ArrowRight'
  const dirs = (Object.keys(dirKey) as (keyof typeof dirKey)[]).filter(d => horizontal(d) === inBar)
  // Checkpoint 121: a section heading's menu is the section menu (sections.ts),
  // the same rows as its ⋯ in normal view: Rename section, Move up, Move down,
  // Delete section. Its title alone never steps.
  const headGroup = isHeaderId(m.id) ? m.id.slice(HEADER_PREFIX.length) : null
  if (headGroup) for (const a of sectionActions(headGroup)) items.push({ key: `section-${a.key}`, icon: sectionIcon(a.key) as JSX.Element, label: a.label, run: a.run })
  for (const d of m.steps === false || headGroup ? [] : dirs) {
    // The same check as the step arrows (note 28: apps stop above Terminal and "You").
    if (!canStepItem(m.id, m.zone, d === 'ArrowLeft' || d === 'ArrowUp' ? -1 : 1)) continue
    items.push({ key: d, icon: ARROW[d], label: i18nT(dirKey[d]), run: () => {
      let to: ShellZone | null = null
      trackMove(m.id, m.label, () => { to = stepItem(m.id, m.zone, d) })
      if (to) announceStep(m.label, m.zone, to, d)
    } })
  }
  for (const z of ['top', 'sidebar', 'bottom'] as const) {
    if (z === m.zone || isHeaderId(m.id) || !placesOf(m.id).includes(z)) continue
    items.push({ key: `to-${z}`, label: i18nT('nav.layout_kbd_move_to', { place: zoneLabel(z) }), run: () => {
      trackMove(m.id, m.label, () => moveInto(m.id, z, 'end'))
      announceMoved(m.label, z, m.id)
    } })
  }
  // Note 7b: inside a bar, its other groups by name.
  if (m.zone === 'top' || m.zone === 'bottom') for (const x of groupMoves(m.zone, m.id, m.label)) items.push({ key: x.key, label: x.label, run: () => trackMove(m.id, m.label, x.run) })
  if (inBar && offersStyle(m.id)) {
    const iconOnly = m.id === SEARCH_ITEM ? searchStyle === 'icon' : styleOf(m.id) === 'icon'
    items.push({ key: 'style', label: i18nT(iconOnly ? (m.id === SEARCH_ITEM ? 'nav.layout_search_field' : 'nav.layout_style_label') : 'nav.layout_search_icon'), run: () => {
      if (m.id === SEARCH_ITEM) {
        setSearchStyle(iconOnly ? 'field' : 'icon')
        announceLayout(i18nT(iconOnly ? 'nav.layout_search_now_field' : 'nav.layout_search_now_icon'))
      } else {
        setItemStyle(m.id, iconOnly ? 'label' : 'icon')
        announceLayout(i18nT(iconOnly ? 'nav.layout_now_label' : 'nav.layout_now_icon', { item: m.label }))
      }
    } })
  }
  // Checkpoint 114: a pinned session or bot in the sidebar moves between the
  // user's sections (sections.ts).
  if (m.zone === 'sidebar' && fitsSection(m.id)) {
    const groups = readSidebarGroups()
    const sections = groups.filter(g => isUserSection(g.id))
    const inSection = sections.find(g => g.items.includes(m.id))
    for (const g of sections) if (g !== inSection) items.push({ key: `section-${g.id}`, label: i18nT('nav.rail_move_to_section', { name: groupTitle(g) }), run: () => trackMove(m.id, m.label, () => moveItemToSection(m.id, g.id)) })
    // Checkpoint 121: an app goes back to Apps; a session or bot to the main list.
    const apps = groups.find(g => g.id === APPS_GROUP_ID)
    if (inSection && !isEntityPin(m.id) && apps) items.push({ key: 'section-apps', label: i18nT('nav.rail_move_to_section', { name: groupTitle(apps) }), run: () => trackMove(m.id, m.label, () => moveItemToSection(m.id, APPS_GROUP_ID)) })
    else if (inSection) items.push({ key: 'section-main', label: i18nT('nav.rail_move_to_main'), run: () => trackMove(m.id, m.label, () => moveItemToSection(m.id, null)) })
    items.push({ key: 'section-new', label: i18nT('nav.rail_move_to_new_section'), run: () => newSection(m.id) })
  }
  // A sample pinned app in the sidebar is unpinned rather than removed (it goes to the "+" list).
  const unpin = m.zone === 'sidebar' && (isDemoApp(m.id) || isSampleExtra(m.id)) && m.id !== FEATURE2_ITEM && m.id !== CREW_BOARD_ITEM && m.id !== NEW_BOT_ITEM
  if (!isHeaderId(m.id) && canRemove(m.id)) items.push({ key: 'hide', label: i18nT(unpin ? 'nav.layout_unpin_sidebar' : 'nav.layout_kbd_remove'), run: () => hideFromCanvas(m.id, m.label) })

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    const i = list.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]?.focus()
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      list[e.key === 'Home' ? 0 : list.length - 1]?.focus()
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      e.stopPropagation()
      close()
    }
  }
  return (
    <OverlayPortal>
      {/* A click outside closes the menu. */}
      <div className="fixed inset-0 z-[84]" aria-hidden="true" onPointerDown={() => close(false)} />
      <div
        ref={ref}
        role="menu"
        tabIndex={-1}
        aria-label={i18nT('nav.layout_kbd_menu', { item: m.label })}
        onKeyDown={onKey}
        className="fixed z-[85] min-w-[200px] max-w-[280px] rounded-lg border border-border bg-bg-elevated p-1 text-text shadow-xl"
        style={pos ?? { left: m.x, top: m.y, visibility: 'hidden' }}
        data-testid="layout-item-menu"
      >
        {items.map(x => (
          <button
            key={x.key}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => { x.run(); close() }}
            className="block w-full rounded-md border-none bg-transparent px-2.5 py-1.5 text-left text-[13px] text-text cursor-pointer hover:bg-bg-hover focus-visible:bg-bg-hover outline-none"
          >
            <span className="inline-flex items-center gap-2">{x.icon}{x.label}</span>
          </button>
        ))}
      </div>
    </OverlayPortal>
  )
}
