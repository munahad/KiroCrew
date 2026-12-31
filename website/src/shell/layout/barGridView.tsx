/**
 * A bar drawn as three groups, Left, Center and Right (checkpoint 62; the
 * rules are in lib/barGroups.ts). Left packs from the left edge, Center is
 * centred, Right packs from the right edge, on the same three tracks as
 * production Crew's top bar (two equal sides, the middle sized to its items).
 *
 * In "Edit layout" each group shows as a faint draft-grey area (an empty one
 * keeps a small drop area). While an item is dragged, the groups show their
 * names, the one under the pointer lights up, and a line shows the spot in
 * its order. The drop itself is caught by the bar's outline (layoutZones.tsx)
 * or the sidebar's drag (railGroups).
 */
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { GripVertical, MoreHorizontal } from 'lucide-react'

import { OverlayPortal } from '../../components/overlayRoot'

import { NavHistoryArrows } from '../../components/NavHistoryArrows'
import { i18nT } from '../../i18n/t'
import { ADD_GROUP, BAR_GROUPS, EQUAL_TRACKS, MORE_PX, barTracks, clearBarMore, guessItemWidth, lastLanded, placeInGroup, setBarMore, splitOverflow, useBarGroups, type BarGroup } from '../../lib/barGroups'
import { useItemStyle } from '../../lib/barGrid'
import {
  FEEDBACK_ITEM, HISTORY_ITEM, LOGO_ITEM, NOTIFY_ITEM, PROFILE_ITEM, REMOTE_ITEM, SEARCH_ITEM, STATUS_ITEM, WIDGET_ITEMS, isGroupMenu, useBarEdges, useChromeDrag, useLayoutEditing, useSearchStyle,
  type BarZone,
} from '../../lib/shellLayout'
import { ShellProfileMenu } from '../nav/railSettingsFlyout'
import FeedbackPill from '../../components/FeedbackPill'
import type { AppShell } from '../appShell'
import { BarItemButton, startItemDrag, useBarItemActions, zoneLabel } from './barItems'
import { NotificationsBellButton } from '../topbar/shellHeader'
import { RemoteCrewSwitcher } from './remoteCrews'
import { SearchTrigger } from './searchTrigger'
import { SidebarStatus } from './sidebarStatus'
import { DragOwnedByParent } from './dragOwner'
import { useGridStyle } from '../../lib/editOption'
import { BarStyleChooser, offersStyle } from './barStyleChooser'
import { ItemMoreButton, readHeldItem, useCanvasEditing, useLayoutItemProps } from './keyboardMove'
import { layoutItemLabel, useDragOnlyEditing } from './dragOnlyEdit'
import { RailHeaderGlyph } from '../nav/railChrome'
import { AreaAddButton, registerShellApps } from './areaAdd'
import { useBareAreas } from './pickedTemplate'
import { isSideEdge } from './barMove'
import { GroupMenuButton } from './compactMenus'
import { useBarContextMenu } from './barContextMenu'

const WIDGETS = new Set<string>(WIDGET_ITEMS)

/** Items that draw their own outline (search field, Crews chip): no second one. */
export const CHIPLESS = new Set<string>([SEARCH_ITEM, REMOTE_ITEM])

/** The sidebar row grid's look (sidebarColumn.tsx), by the prototype's grid
 *  switch (lib/editOption.ts). Since checkpoint 62 the bars have groups, not
 *  a grid; the switch also sets how their group areas look (BarGrid).
 *  Drafting: neutral tints of the theme's text colour, a graph-paper grid in
 *  any theme. Minimal: fainter neutral lines, and the row an item would take
 *  outlined rather than filled. Never the accent colour (Muna's rule: no
 *  purple grid). The tints are CSS variables these classes set. */
export const GRID_LINE = 'var(--grid-line)'
export const GRID_FILL = 'var(--grid-fill)'
export const GRID_EDGE = 'var(--grid-edge)'

/** Classes that define the grid tints for the current grid style. */
export function useGridVarsClass(): string {
  return useGridStyle() === 'minimal'
    ? '[--grid-line:color-mix(in_srgb,var(--text)_10%,transparent)] [--grid-fill:color-mix(in_srgb,var(--text)_7%,transparent)] [--grid-edge:color-mix(in_srgb,var(--text)_40%,transparent)]'
    : '[--grid-line:color-mix(in_srgb,var(--text)_14%,transparent)] [--grid-fill:color-mix(in_srgb,var(--text)_10%,transparent)] [--grid-edge:color-mix(in_srgb,var(--text)_45%,transparent)]'
}

/** Checkpoint 65 (note 19): option 1's item controls (handle, ‹ › ⋯) no
 *  longer take room in the bar. They show on hover or keyboard focus just
 *  outside it (keyboardMove.tsx, ItemMoreButton), so a bar holds as much in
 *  edit mode as after Done, and More does not appear early. */
export const BAR_CONTROLS_PX = 0

/** One item in a bar group. While editing it is draggable, focusable and
 *  movable by keyboard and its menu (keyboardMove.tsx); a click opens its
 *  style switch. The item's own controls (option 1) sit beside the item
 *  element inside its wrapper, not inside it, so each is its own Tab stop.
 *  Option 1 (`inline`): the handle, the item and its ‹ › ⋯ sit side by side
 *  inside the bar, never over the item and never hanging below the bar. */
function BarItem({ id, zone, label, cellRef, editing, chip, inline, faded, standing, onPointerEnter, onPointerLeave, onPick, controls, children }: {
  /** Checkpoint 108: the bar stands on a side edge; the item is one icon cell of its column. */
  standing: boolean
  /** Option 1: drawn as a small outlined chip, like option 3's drawing. */
  chip: boolean
  /** Option 1: the controls take their own space beside the item. */
  inline: boolean
  /** Show the item's arrows and "⋯" (off while its style switch is open there). */
  controls: boolean
  id: string; zone: BarZone; label: string; cellRef: (el: HTMLDivElement | null) => void
  editing: boolean; faded: boolean
  onPointerEnter: () => void; onPointerLeave: () => void; onPick: () => void; children: ReactNode
}) {
  const kbd = useLayoutItemProps(id, zone, label)
  const inMoreList = useContext(InMoreList)
  // Option 1 draws its handle with the item's other controls, outside the bar (note 19).
  const grip = inline ? null : <GripVertical size={12} aria-hidden="true" className="absolute left-0 top-1/2 -translate-y-1/2 text-muted opacity-0 group-hover/edit:opacity-100 group-focus-within/edit:opacity-100" />
  return (
    <div
      ref={cellRef}
      onPointerEnter={editing ? onPointerEnter : undefined}
      onPointerLeave={editing ? onPointerLeave : undefined}
      data-bar-item={id}
      // In a More list the row, not the cell, places the controls (note 82).
      // Checkpoint 108: standing, a cell is an icon's height and the column's
      // width, centered, so the items stack one under another (JetBrains tool
      // window bar on a side), never stretched to the bar's height.
      className={`${inMoreList ? '' : 'relative'} flex shrink-0 items-center ${standing && !inMoreList ? 'min-h-9 w-full justify-center' : chip ? 'h-[calc(100%-8px)]' : 'h-full'} ${editing ? 'group/edit' : ''}`}
    >
      {/* While editing `kbd` makes this a focusable button with its keyboard
          path (Space, arrows, Delete, Shift+F10); lint cannot see the spread role. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
      <div
        {...kbd}
        onClick={editing && offersStyle(id) ? onPick : undefined}
        draggable={editing}
        onDragStart={editing ? e => startItemDrag(e, id) : undefined}
        className={inline && editing
          ? `relative flex h-full min-w-0 flex-1 items-center gap-1 rounded-md outline-none cursor-grab active:cursor-grabbing [&_*]:cursor-grab focus-visible:ring-2 focus-visible:ring-accent data-[held]:ring-2 data-[held]:ring-accent ${faded ? 'opacity-40' : ''}`
          : `relative flex h-full items-center justify-center outline-none ${
          chip ? 'rounded-md border border-border bg-bg' : ''} ${
          faded ? 'opacity-40' : ''
        } ${editing ? 'rounded-md cursor-grab active:cursor-grabbing [&_*]:cursor-grab hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-accent data-[held]:ring-2 data-[held]:ring-accent data-[held]:bg-accent-subtle' : ''}`}
      >
        {editing && grip}
        {inline && editing
          ? <span className={`flex h-full min-w-0 flex-1 items-center justify-center rounded-md group-hover/edit:bg-bg-hover ${chip ? 'border border-border bg-bg' : ''}`}>{children}</span>
          : children}
      </div>
      {editing && (inline || controls) && <ItemMoreButton id={id} zone={zone} label={label} inline={inline} inRow={inMoreList} />}
    </div>
  )
}

/** Note 82: set inside a More list, whose rows draw their controls in-row. */
const InMoreList = createContext(false)

/** Each item's drawn width in a bar, by bar, mode and id (px). */
const MEASURED: Record<string, number> = {}

/**
 * A group's More button (⋯) and its list of the items that did not fit.
 * Outside edit mode the list opens or runs each item like the item itself
 * (a page or app row; a widget drawn in place). In edit mode each one is the
 * same movable item as in the bar: draggable, with its keyboard path and
 * item menu (arrows, Move to, Remove). While an item is dragged the list
 * lets the pointer through, so a drop reaches the bar under it.
 */
function BarMore({ zone, sections, editing, meta, act, renderCell, renderWidget, nameOf, onOpen }: {
  /** Note 21: the name to show beside an item in the edit-mode list, when
   *  the item itself does not show one (icon only); null when it does. */
  nameOf: (id: string) => string | null
  /** Called when the list opens (the style switch gives way, note 20). */
  onOpen: () => void
  zone: BarZone
  /** Note 133: the bar's one More lists each group's hidden items under its name. */
  sections: readonly { group: BarGroup; ids: readonly string[] }[]
  editing: boolean
  meta: (id: string, size?: number) => { label: string; icon: ReactNode } | null
  act: (id: string) => void
  renderCell: (id: string) => ReactNode
  renderWidget: (id: string) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ids = sections.flatMap(x => x.ids)
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const drag = useChromeDrag()
  const edge = useBarEdges()[zone]
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null
      if (btn.current?.contains(t) || list.current?.contains(t) || t?.closest('[data-testid="layout-item-menu"]')) return
      setOpen(false)
    }
    window.addEventListener('pointerdown', away, true)
    // Checkpoint 111: Escape anywhere closes the open list (the topmost open
    // thing) and puts focus back on its button, unless an item's own menu
    // sits above it.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[data-testid="layout-item-menu"]')) return
      e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus()
    }
    window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true) }
  }, [open])
  // Nothing left behind More (an item was dragged out): it closes.
  useEffect(() => { if (ids.length === 0) setOpen(false) }, [ids.length])
  // Note 21: a resize moves the button, so the list closes rather than float away.
  useEffect(() => {
    if (!open) return
    onOpen()
    const shut = () => setOpen(false)
    window.addEventListener('resize', shut)
    return () => window.removeEventListener('resize', shut)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  // Opening moves focus to the first item in the list (review item 5): the
  // list is portaled to the page's end, so Tab alone would never reach it.
  useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(editing ? '[data-layout-item], button' : 'button, [tabindex="0"]')?.focus())
  }, [open, editing])
  const close = () => { setOpen(false); btn.current?.focus() }
  const r = open ? btn.current?.getBoundingClientRect() : undefined
  // The bar's own box: a list beside a standing bar starts past its edge.
  const barBox = open ? (btn.current?.closest('[data-move-bar]') ?? btn.current)?.getBoundingClientRect() : undefined
  // "More in Top bar": told apart from each item's own "More actions".
  const label = i18nT('nav.layout_bar_more_menu', { place: zoneLabel(zone) })
  /** Outside edit mode the list is a menu: arrow keys, Home and End move
   *  between its items; Escape closes it and returns to the button. */
  const onListKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return }
    if (!asMenu) return
    const items = [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
    if (items.length === 0) return
    const i = items.indexOf(document.activeElement as HTMLElement)
    const to = e.key === 'ArrowDown' ? (i + 1) % items.length : e.key === 'ArrowUp' ? (i - 1 + items.length) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1
    if (to < 0) return
    e.preventDefault()
    items[to].focus()
  }
  const widget = (id: string) => WIDGETS.has(id) || id === LOGO_ITEM
  // A menu only when every row is a menu item (pages, apps, toggles); with a
  // widget drawn in place, or while editing, the list is a plain group.
  const asMenu = !editing && ids.every(id => !widget(id) && meta(id, 16))
  return (
    <>
      <button
        ref={btn}
        type="button"
        data-testid={`bar-more-${zone}`}
        aria-label={label}
        title={label}
        {...(asMenu ? { 'aria-haspopup': 'menu' as const } : {})}
        aria-expanded={open}
        aria-controls={open ? `bar-more-${zone}-list` : undefined}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) } }}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-none bg-transparent text-muted hover:bg-bg-hover hover:text-text cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>
      {open && r && (
        <OverlayPortal>
          {/* The list's own keys (arrows, Escape) sit on its group or menu
              container, which is where a menu's arrow keys belong. */}
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
          <div
            ref={list}
            id={`bar-more-${zone}-list`}
            role={asMenu ? 'menu' : 'group'}
            aria-label={label}
            data-testid={`bar-more-list-${zone}`}
            // Checkpoint 111 (cp110 test F3): Escape closes this list first,
            // not the edit session (escapeOwnedByOverlay, checkpoint 106).
            data-escape-owner=""
            onKeyDown={onListKey}
            className={`fixed z-[83] flex min-w-[200px] max-w-[320px] flex-col gap-0.5 rounded-lg border border-border bg-bg-elevated p-1 text-text shadow-xl ${drag.id !== null ? 'pointer-events-none opacity-60' : ''}`}
            // Note 149: under the ⋯ button, its right edge on the button's
            // (the menu's usual spot for a trigger at the window's end).
            // Checkpoint 108: a bar standing on a side edge opens its list
            // beside the button, toward the page, its foot on the button's
            // foot, so it never runs past the window's bottom (a menu stays
            // inside the window: Material menus, "position"). It scrolls when
            // taller than the window.
            style={{ maxHeight: window.innerHeight - 16, overflowY: 'auto', ...(isSideEdge(edge)
              ? { bottom: Math.max(8, window.innerHeight - r.bottom), ...(edge === 'left' ? { left: (barBox ?? r).right + 4 } : { right: window.innerWidth - (barBox ?? r).left + 4 }) }
              : { right: Math.max(8, window.innerWidth - r.right), ...(edge === 'bottom' ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) }) }}
          >
            {sections.filter(x => x.ids.length > 0).map(sec => (
              // Small Left / Center / Right headings (note 133).
              <div key={sec.group} role="group" aria-label={groupLabel(sec.group)} className="flex flex-col gap-0.5">
                <div aria-hidden="true" className="px-2 pt-1 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">{groupLabel(sec.group)}</div>
            {sec.ids.map(id => {
              if (editing) {
                const name = nameOf(id)
                return (
                  <div key={id} className="group/listrow relative flex h-9 min-w-0 items-center gap-2 px-1 pr-20">
                    <InMoreList.Provider value>{renderCell(id)}</InMoreList.Provider>
                    {name && <span aria-hidden="true" className="min-w-0 truncate text-[13px] text-text">{name}</span>}
                  </div>
                )
              }
              const m = widget(id) ? null : meta(id, 16)
              if (!m) return <div key={id} className="flex min-h-8 items-center px-1.5">{renderWidget(id)}</div>
              return (
                <button
                  key={id}
                  type="button"
                  role={asMenu ? 'menuitem' : undefined}
                  tabIndex={asMenu ? -1 : undefined}
                  onClick={() => { act(id); setOpen(false) }}
                  className="flex w-full items-center gap-2 rounded-md border-none bg-transparent px-2 py-1.5 text-left text-[13px] text-text cursor-pointer hover:bg-bg-hover focus-visible:bg-bg-hover outline-none"
                >
                  <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center text-muted">{m.icon}</span>
                  <span className="min-w-0 truncate">{m.label}</span>
                </button>
              )
            })}
              </div>
            ))}
          </div>
        </OverlayPortal>
      )}
    </>
  )
}

/** The name of a bar group, as shown while dragging and in menus. */
export function groupLabel(g: BarGroup): string {
  return i18nT(g === 'left' ? 'nav.layout_group_left' : g === 'center' ? 'nav.layout_group_center' : 'nav.layout_group_right')
}

/** The drop line inside a bar group: neutral, never the accent colour. */
export function GroupDropLine() {
  return <span aria-hidden="true" data-testid="bar-group-line" className="h-5 w-0.5 shrink-0 rounded-full bg-text/70" />
}

/** The three tracks of production Crew's top bar: equal sides, the middle
 *  sized to what it holds, so the Center group stays centred. */
export const GROUP_TRACKS = EQUAL_TRACKS
export const GROUP_JUSTIFY: Record<BarGroup, string> = { left: 'justify-start', center: 'justify-center', right: 'justify-end' }

export function BarGrid({ zone, shell, renderStatus }: {
  zone: BarZone
  shell: AppShell
  /** The top bar draws status as its readout capsule and bell; the bottom bar
   *  uses the sidebar's compact status row. */
  renderStatus?: () => ReactNode
}) {
  const dragOnly = useDragOnlyEditing()
  // Checkpoint 98: a bar an "All in" template emptied and an item brought back
  // shows only its items: no "+", no "Drop here" (pickedTemplate.ts).
  const bare = useBareAreas()[zone]
  const groups = useBarGroups(zone)
  const { drawable, meta, act } = useBarItemActions(shell)
  // The area "+" lists apps not shown; it has no shell of its own.
  registerShellApps(shell.allAppGroup, shell.terminalEnabled)
  // Note 56 (checkpoint 68): main's "Show search in the top bar" off hides
  // search from the top bar outside edit mode (Edit layout can still move it).
  const editingNow = useLayoutEditing()
  const searchOff = zone === 'top' && shell.topbarSearch === false && !editingNow
  const shown = (id: string) => (id === SEARCH_ITEM ? !searchOff : id === LOGO_ITEM || WIDGETS.has(id) || isGroupMenu(id) || drawable(id))
  const key = BAR_GROUPS.map(g => groups[g].join()).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ids = useMemo(() => BAR_GROUPS.flatMap(g => groups[g]).filter(shown), [key, shell.terminalEnabled, shell.hasRenderableMobileConnect, shell.allAppGroup])

  // Edit mode is on (`live`), and the items here can be edited (`editing`):
  // not in option 2, whose window is locked behind its list. Locked, the
  // bar draws as the real window, with nothing in it to press or focus.
  const live = useLayoutEditing()
  const editing = useCanvasEditing()
  // Right-click (or Shift+F10) outside edit mode: move this item or open Edit layout.
  // Option 1 while editing: a right-click on empty bar space offers Remove all.
  const barMenu = useBarContextMenu(zone, live && !dragOnly)
  const drag = useChromeDrag()
  // Drafting: every group shows a dashed draft-grey outline while editing.
  // Minimal: no outlines; only an empty group keeps a faint tint, and the
  // group under the pointer lights up. Neutral in both, never the accent.
  const minimal = useGridStyle() === 'minimal'
  const dragging = editing && drag.id !== null
  const target = dragging && drag.over === zone && drag.group ? drag.group : null

  // More (overflow): the bar's width and each item's drawn width, measured
  // after every render; a window resize re-flows items in and out of More.
  const rootRef = useRef<HTMLDivElement>(null)
  const [barWidth, setBarWidth] = useState(0)
  // Checkpoint 99: a bar standing on a side edge is one column of icons with
  // no More (barMove.css); its width says nothing about what fits.
  const standing = isSideEdge(useBarEdges()[zone])
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    // Checkpoint 107: standing on a side edge, the room is the bar's height.
    const read = () => { const r = el.getBoundingClientRect(); setBarWidth(standing ? r.height : r.width) }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [standing])
  const styleOf = useItemStyle()
  const searchStyle = useSearchStyle()
  const mode = dragOnly ? 'edit1' : editing ? 'edit' : 'view'
  const [, setMeasured] = useState(0)
  const widthOf = (id: string) => MEASURED[`${zone}:${mode}:${id}`] ?? (guessItemWidth(id, styleOf(id) === 'icon') + (dragOnly ? BAR_CONTROLS_PX : 0))
  // Runs after every render on purpose (no dependency list): any render may
  // change an item's width. It only sets state when a width moved by more
  // than 1px, so it settles after one extra render and cannot loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = rootRef.current
    // Checkpoint 108: standing widths are an icon column's, not the row's.
    if (!el || standing) return
    let changed = false
    for (const c of el.querySelectorAll<HTMLElement>('[data-bar-group] > [data-bar-item]')) {
      const k = `${zone}:${mode}:${c.dataset.barItem}`
      const w = c.getBoundingClientRect().width
      if (w > 0 && Math.abs((MEASURED[k] ?? 0) - w) > 1) { MEASURED[k] = w; changed = true }
    }
    if (changed) setMeasured(t => t + 1)
  })
  const visibleGroups = { left: groups.left.filter(shown), center: groups.center.filter(shown), right: groups.right.filter(shown) }
  // Besides its items each group needs its padding while editing (px-1),
  // and option 1's add group its "+" (kept during a drag too, so nothing
  // jumps); the three tracks have gaps between them (review item 4).
  const pad = editing ? 8 : 0
  const extra = { left: pad, center: pad, right: pad }
  if (dragOnly) extra[ADD_GROUP[zone]] += 28
  // Note 161a: option 1's bottom bar Left group keeps more room inside its
  // dashed edge (pl-[11px] below), so the edge does not run close beside a chip.
  // Note 163: 11 px plus the chip's 5 px inset puts the first chip's button
  // 16 px from the edge, on the 4/8 px grid.
  // Checkpoint 97 (alignment spec A4): no extra left room in the bottom bar.
  // Note 137: while editing, the bar overflows at the same point as after
  // Done: the split is worked out from each item's width outside edit mode
  // (measured before Edit layout opened), with no edit padding. Only the
  // item that just landed here stays out of More (note 15).
  const viewWidth = (id: string) => MEASURED[`${zone}:view:${id}`] ?? guessItemWidth(id, styleOf(id) === 'icon')
  const viewSplit = splitOverflow(visibleGroups, viewWidth, barWidth, {}, 8, editing ? lastLanded(zone) : null)
  // Note 141: edit mode's chips are wider (option 1's arrows and ⋯, the
  // groups' padding). When what Done shows does not fit at those widths, a
  // few more items go into More, so chips never draw on top of each other
  // and Search stays inside Center. When it fits, the split is Done's.
  // Checkpoint 107: standing on a side edge (1c), the bar is one column of
  // icons, as a tool window bar on a side is (JetBrains). Items wider than an
  // icon (the Crews chips, search, the readouts) and items past the column's
  // height go behind the bar's More, as an app bar's overflow menu does
  // (Material top app bar: showAsAction ifRoom / never).
  const standSplit = (): typeof viewSplit => {
    // One icon cell (36 px) plus the column's 6 px gap; room is kept for More
    // and the bar's 8 px padding at each end.
    const ICON = 36, PITCH = ICON + 6
    const fits = Math.max(0, Math.floor((barWidth - 16 - PITCH) / PITCH))
    let left = fits
    const out = {} as typeof viewSplit
    for (const g of BAR_GROUPS) {
      const shownG: string[] = []
      for (const id of visibleGroups[g]) {
        // Measured widths are clamped while standing, so wide items are named.
        // Checkpoint 108: an item with a label stands as its icon (barMove.css
        // drops the label; the hover tip and aria name keep it). Only items
        // with no icon form go behind More.
        const wide = id === REMOTE_ITEM || id === STATUS_ITEM
        // Back and Forward stand as two icons, one above the other.
        const cost = id === HISTORY_ITEM ? 2 : 1
        if (!wide && left >= cost) { shownG.push(id); left -= cost }
      }
      out[g] = { shown: shownG, more: visibleGroups[g].filter(id => !shownG.includes(id)) }
    }
    out.tracks = viewSplit.tracks
    return out
  }
  const split = standing && barWidth > 0 ? standSplit() : mode === 'view' ? viewSplit : (() => {
    const viewMore = BAR_GROUPS.some(g => viewSplit[g].more.length > 0)
    const s = splitOverflow({ left: viewSplit.left.shown, center: viewSplit.center.shown, right: viewSplit.right.shown }, widthOf, barWidth, viewMore ? { ...extra, right: extra.right + MORE_PX } : extra, 8, lastLanded(zone))
    for (const g of BAR_GROUPS) s[g] = { shown: s[g].shown, more: visibleGroups[g].filter(id => !s[g].shown.includes(id)) }
    return s
  })()
  const anyMore = BAR_GROUPS.some(g => split[g].more.length > 0)
  // The tracks follow what is drawn now (edit padding included).
  const tracks = mode === 'view' ? split.tracks
    : barTracks({ left: split.left.shown, center: split.center.shown, right: split.right.shown }, widthOf, barWidth, extra, 6, anyMore)
  const moreKey = BAR_GROUPS.map(g => split[g].more.join()).join('|')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setBarMore(zone, { left: split.left.more, center: split.center.more, right: split.right.more }) }, [zone, moreKey])
  // A bar no longer drawn (hidden after Done, the phone) has nothing behind More.
  useEffect(() => () => clearBarMore(zone), [zone])

  // "Icon only" or "Icon and label" (barStyleChooser.tsx): offered under an
  // item right after it lands in this bar, and while the pointer rests on it.
  const cellEls = useRef<Record<string, HTMLDivElement | null>>({})
  const [fresh, setFresh] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const leaveTimer = useRef(0)
  const prevIds = useRef<string[] | null>(null)
  useEffect(() => {
    const before = prevIds.current
    prevIds.current = ids
    if (!editing || !before) return
    // An item carried by keyboard is still moving: no switch until it is dropped.
    const arrived = ids.find(id => !before.includes(id) && offersStyle(id) && id !== readHeldItem())
    if (arrived) setFresh(arrived)
  }, [ids, editing])
  // Gone when edit mode ends, a new drag starts, or a press lands elsewhere.
  useEffect(() => { if (!editing || drag.id !== null) { setFresh(null); setHovered(null) } }, [editing, drag.id])
  useEffect(() => {
    if (!fresh) return
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null
      if (!t?.closest('[data-testid="bar-style-chooser"]') && !cellEls.current[fresh]?.contains(t)) setFresh(null)
    }
    // Note 20: any other action closes it too: a key pressed outside it (a
    // keyboard move, a menu), a resize, or a scroll.
    const key = (e: KeyboardEvent) => {
      // Note 52: a modifier pressed alone (say, starting a shortcut) is not an action.
      if (e.key === 'Shift' || e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt') return
      const t = e.target as Element | null
      if (!t?.closest?.('[data-testid="bar-style-chooser"]')) setFresh(null)
    }
    const shut = () => setFresh(null)
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', key, true)
    window.addEventListener('resize', shut)
    window.addEventListener('wheel', shut, { passive: true })
    // Note 53: keyboard and touch scrolling too.
    window.addEventListener('scroll', shut, true)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', shut)
      window.removeEventListener('wheel', shut)
      window.removeEventListener('scroll', shut, true)
    }
  }, [fresh])
  const hoverOn = (id: string) => { window.clearTimeout(leaveTimer.current); if (offersStyle(id)) setHovered(id) }
  const hoverOff = () => { window.clearTimeout(leaveTimer.current); leaveTimer.current = window.setTimeout(() => setHovered(null), 250) }
  // Option 1 offers the style in each item's "⋯" menu, so its switch shows
  // only right after an item lands or is clicked, not on every hover (it
  // would cover the item's arrows).
  const chooserFor = editing && drag.id === null ? ((dragOnly ? null : hovered) ?? fresh) : null
  const chooserAnchor = chooserFor && ids.includes(chooserFor) ? cellEls.current[chooserFor] : null
  // Note 21: in the edit-mode More list, an item drawn without its name gets
  // it beside it, as the list shows after Done.
  const moreName = (id: string): string | null => {
    const iconOnly = id === SEARCH_ITEM ? searchStyle === 'icon' : offersStyle(id) && styleOf(id) === 'icon'
    const nameless = iconOnly || id === LOGO_ITEM || id === NOTIFY_ITEM || id === HISTORY_ITEM || id === PROFILE_ITEM
    return nameless ? (id === SEARCH_ITEM || WIDGETS.has(id) || id === LOGO_ITEM ? layoutItemLabel(id) : meta(id)?.label ?? layoutItemLabel(id)) : null
  }

  const render = (id: string): ReactNode => {
    switch (id) {
      case SEARCH_ITEM:
        // Checkpoint 108: standing on a side edge, search is its magnifier
        // button (the collapsed sidebar's form), named by its tip.
        return standing
          ? <SearchTrigger variant="sidebar" collapsed onOpen={shell.commandPalette.openPalette} launcherOwned={!!shell.slotOwners['quick-search']} />
          : <SearchTrigger variant="top" onOpen={shell.commandPalette.openPalette} launcherOwned={!!shell.slotOwners['quick-search']} />
      case STATUS_ITEM:
        return renderStatus ? renderStatus() : <SidebarStatus shell={shell} collapsed={false} />
      case NOTIFY_ITEM:
        // Checkpoint 97: production's "Request a Feature" pill sits just
        // before the bell in the top bar, in the Default (production) frame.
        // Checkpoint 108: standing on a side edge the bar holds icons only,
        // so the pill (a labelled button) is left out there.
        // Checkpoint 120: the pill is its own item now (FEEDBACK_ITEM, below).
        return <NotificationsBellButton />
      case FEEDBACK_ITEM:
        // Checkpoint 120: production's Request a Feature pill, its own item
        // just before the bell. Icon only, or standing on a side edge: its
        // lightbulb button (barItems.tsx) instead.
        if (zone !== 'top' || standing || styleOf(FEEDBACK_ITEM) === 'icon') return <BarItemButton id={id} zone={zone} shell={shell} />
        return <span className="tb-drop-feedback flex items-center"><FeedbackPill onRequestFeature={() => { void shell.requestFeature() }} onReportProblem={() => shell.setReportProblemOpen(true)} /></span>
      case REMOTE_ITEM:
        return <RemoteCrewSwitcher />
      case HISTORY_ITEM:
        return <NavHistoryArrows vertical={standing} />
      case PROFILE_ITEM:
        return <ShellProfileMenu shell={shell} compact={zone} />
      case LOGO_ITEM:
        // Note 113: the logo honours its Icon and label switch, showing the
        // wordmark beside the glyph unless set to icon only.
        return (
          <span data-layout-logo role="img" aria-label={i18nT('nav.layout_locked_logo')} className="flex h-7 items-center gap-2 px-1">
            <RailHeaderGlyph avatar={shell.avatar} boxClass="w-6 h-6" iconSize={16} />
            {styleOf(LOGO_ITEM) !== 'icon' && <span className="text-[13px] font-bold tracking-[.08em] uppercase whitespace-nowrap"><span className="text-muted">{shell.botName.includes(' ') ? shell.botName.slice(0, shell.botName.lastIndexOf(' ') + 1) : shell.botName}</span>{shell.botName.includes(' ') && <span className="text-accent/90">{shell.botName.slice(shell.botName.lastIndexOf(' ') + 1)}</span>}</span>}
          </span>
        )
      default:
        // Checkpoint 100 (Compact): a group button and its menu.
        if (isGroupMenu(id)) return <GroupMenuButton id={id} shell={shell} />
        return <BarItemButton id={id} zone={zone} shell={shell} />
    }
  }

  const cell = (id: string) => (
    <BarItem
      key={id}
      id={id}
      zone={zone}
      label={id === SEARCH_ITEM || id === LOGO_ITEM ? layoutItemLabel(id) : meta(id)?.label ?? layoutItemLabel(id)}
      cellRef={el => { cellEls.current[id] = el }}
      editing={editing}
      chip={dragOnly && !CHIPLESS.has(id)}
      inline={dragOnly}
      faded={dragging && id === drag.id}
      standing={standing}
      onPointerEnter={() => hoverOn(id)}
      onPointerLeave={hoverOff}
      onPick={() => setFresh(id)}
      controls={chooserFor !== id}
    >
      <div className={`w-max flex items-center ${dragOnly ? 'px-1' : ''}`}>
        {/* The cell drags the item, so the widget's own drag is off, and
            while editing presses pass through to the cell: a menu
            trigger would otherwise take the press and block the drag. */}
        <div className={live ? '[&_*]:pointer-events-none' : 'contents'} {...(live ? { inert: '' } : {})}>
          <DragOwnedByParent.Provider value>{render(id)}</DragOwnedByParent.Provider>
        </div>
      </div>
    </BarItem>
  )

  const group = (g: BarGroup) => {
    const all = groups[g].filter(shown)
    const { shown: list, more } = split[g]
    const lit = target === g
    // Right's hidden items sit before its shown ones (More at its left end).
    const before = g === 'right' ? more : []
    // The drop line's spot counts the group's other items (the dragged one
    // stays drawn, faded, where it was); its index is in the whole group.
    const others = list.filter(id => id !== drag.id)
    const hiddenBefore = before.filter(id => id !== drag.id).length
    const lineAt = lit ? Math.max(0, Math.min((drag.index ?? all.length) - hiddenBefore, others.length)) : -1
    const out: ReactNode[] = []
    // Note 133: the bar's one More, at its right end.
    const moreBtn = g === 'right' && anyMore ? <BarMore key="more" zone={zone} sections={BAR_GROUPS.map(x => ({ group: x, ids: split[x].more }))} editing={editing} meta={meta} act={act} renderCell={cell} renderWidget={render} nameOf={moreName} onOpen={() => { setFresh(null); setHovered(null) }} /> : null
    let n = 0
    for (const id of list) {
      if (id !== drag.id && n === lineAt) out.push(<GroupDropLine key="line" />)
      out.push(cell(id))
      if (id !== drag.id) n++
    }
    if (lineAt >= others.length) out.push(<GroupDropLine key="line" />)
    // "+" (option 1): where a click adds, the end of this bar's add group.
    // Checkpoint 114 (Muna): none at the top bar's right end any more.
    if (dragOnly && !bare && drag.id === null && g === ADD_GROUP[zone] && zone !== 'top') {
      out.push(<AreaAddButton key="add" zone={zone} onAdd={id => placeInGroup(zone, id)} className="shrink-0" />)
    }
    if (moreBtn) out.push(moreBtn)
    const empty = list.length === 0
    return (
      <div
        key={g}
        data-bar-group={g}
        {...(editing ? { role: 'group', 'aria-label': groupLabel(g) } : {})}
        data-bar-hidden-before={before.join(',')}
        data-testid={`bar-group-${zone}-${g}`}
        className={`relative flex h-full min-w-0 items-center gap-1.5 ${GROUP_JUSTIFY[g]} ${g === 'center' ? '' : '[overflow-x:clip]'} ${
          editing ? `rounded-md px-1 transition-colors ${empty ? 'min-w-[48px]' : ''} ${
            lit ? 'bg-text/10 outline outline-1 outline-text/45 -outline-offset-1'
              : minimal ? (empty ? 'bg-text/5' : '')
                : 'outline-dashed outline-1 outline-text/40 -outline-offset-1'}` : ''}`}
      >
        {out}
        {/* Checkpoint 114 (Muna): no "Drop here" words; an empty group shows
            as a drop target by its look (its dashed box) only. */}
        {/* The group's name, only while something is being dragged. */}
        {dragging && (
          <span
            aria-hidden="true"
            // Note 22: a little bigger and inside the group, off its dashed
            // line, on the edge away from the page, where the bar's own tag
            // (on the page-facing edge) cannot cover it.
            data-testid={`bar-group-name-${zone}-${g}`}
            className={`pointer-events-none absolute ${zone === 'top' ? 'top-[3px]' : 'bottom-[3px]'} left-1.5 z-10 rounded-sm bg-bg-elevated/80 px-0.5 text-[10px] font-medium uppercase leading-none tracking-wide ${lit ? 'text-text' : 'text-muted'}`}
          >
            {groupLabel(g)}
          </span>
        )}
      </div>
    )
  }

  return (
    // Right-click opens this bar's menu; the keyboard path is Shift+F10 on a
    // focused item, handled by the same props.
    <div
      ref={rootRef}
      data-bar-grid={zone}
      data-layout-zone={zone}
      className={`relative grid h-full w-full min-w-0 items-center ${editing ? 'gap-1.5 py-0.5' : 'gap-2'}`}
      style={{ gridTemplateColumns: tracks }}
      {...barMenu.props}
    >
      {barMenu.menu}
      {BAR_GROUPS.map(group)}
      {chooserFor && chooserAnchor && (
        <BarStyleChooser
          id={chooserFor}
          label={chooserFor === SEARCH_ITEM ? i18nT('nav.layout_locked_search') : meta(chooserFor)?.label ?? layoutItemLabel(chooserFor)}
          zone={zone}
          anchor={chooserAnchor}
          onPointerEnter={() => hoverOn(chooserFor)}
          onPointerLeave={hoverOff}
        />
      )}
    </div>
  )
}
