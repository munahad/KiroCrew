/**
 * The desktop sidebar drawn as a column of rows (design exploration; the rules
 * are in lib/sidebarGrid.ts). Every row stays where it was dropped, gaps
 * included, like the bars' cells: "You" can sit at the very bottom with empty
 * rows above it. While an item is dragged in "Edit layout", the rows show as
 * a neutral grid, the row it would land on lights up, and the rows in the way
 * slide up or down to show where they will end up.
 *
 * Drags are native, the same as the bars', so a row can go straight onto a bar
 * (layoutZones.tsx catches that drop) and a bar item can come back to any row.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

import { OverlayPortal } from '../../components/overlayRoot'
import { NavToggle } from './appRail'
import { GripVertical } from 'lucide-react'

import { i18nT } from '../../i18n/t'
import { APPS_GROUP_ID, RAIL_PIN_MIME, insertPin, updateRail, type RailGroup } from '../../lib/railLayout'
import {
  LOGO_ITEM, announceLayout, barRowsOnEdge, isWidgetItem, useBarBeside, useBarEdges, useBarOrder, isWindowToggle, moveItem, readChromeDrag, removeFromBars, setSidebarMembership, useLayoutEditing, useShellPlacement,
} from '../../lib/shellLayout'
import { closeSidebarHoles, columnOrder, isLightMovable, lightOrder, lightStep, moveInSidebarList,
  columnIdsOf, commitColumn, isFootItem, isHeaderId, isSidebarApp, packSidebarRows, placeInSidebar, pushAsideInColumn, resolveColumn, setSidebarRowCount, useSidebarRows,
  HEADER_PREFIX, moveSectionToward, moveToSection,
} from '../../lib/sidebarGrid'
import { FALLBACK_GROUP_ID, fitsSection, isUserSection } from '../../lib/railLayout'
import { CHIPLESS, GRID_EDGE, GRID_FILL, GRID_LINE, useGridVarsClass } from '../layout/barGridView'
import { useDragOnlyEditing } from '../layout/dragOnlyEdit'
import { useGridStyle, useTilesPanel } from '../../lib/editOption'
import { ItemMoreButton, forgetSidebarGroups, moveInto, registerSidebarGroups, useCanvasEditing, useLayoutItemProps } from '../layout/keyboardMove'
import { AreaAddButton } from '../layout/areaAdd'
import { isFirstStart, useBareAreas } from '../layout/pickedTemplate'
import { startItemDrag, zoneLabel } from '../layout/barItems'
import { useIsMobile } from '../../hooks/useIsMobile'
import { snapshotLayout } from '../layout/dragOnlyEdit'
import { noteSidebarChange, type SidebarChange } from '../layout/addToSidebar'
import { registerSidebarDropper, useSidebarDropPreview } from './sidebarLightDrop'
import { writePhoneDrawerOrder } from '../layout/phoneDrawerOrder'
import { APPS_FOLD_LIMIT, FoldLine, canFold, foldedRows, useAppsExpanded } from './sectionFold'

/** Checkpoint 80: the column id of the Apps section's Show more row. */
const FOLD_ROW = 'fold:apps'
/** Note 179: the room the Edit layout fold line takes between two rows. */
const FOLD_GAP = 14

/** Checkpoint 70 (note 62): how far a press must move before it picks a row
 *  up outside Edit layout, so a plain click still opens the row (as Crew's
 *  Apps list did). */
const LIGHT_DRAG_PX = 8

/** Swallow the click that ends a light drag, so the dropped row does not open. */
function swallowNextClick(): void {
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation() }
  window.addEventListener('click', stop, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 80)
}

/** Row pitch before a row has been measured: a nav row plus the gap. */
const DEFAULT_PITCH = 34

/** One row of the column. While editing it is draggable, focusable and
 *  movable by keyboard and its menu (keyboardMove.tsx); its own content is
 *  inert, so Tab stops once per row and Enter picks it up instead of opening it.
 *  The row's own controls (option 1) sit beside the item element, not inside
 *  it, so each is its own Tab stop. `live`: edit mode is on, even where the
 *  rows cannot be edited (option 2's locked window): the content stays inert. */
/* Checkpoint 107 (1c): the sidebar lying on the top or bottom edge lays its
   rows out left to right: a row's "top" is its left, its "height" its width.
   Its rows are icons, as a tool window bar's are (JetBrains), and what does
   not fit goes to More, as an app bar's overflow menu does (Material). */
const LyingContext = createContext(false)
/** Where a row sits: down the column, or along the lying row. */
export function rowBox(lying: boolean, top: number, height: number): CSSProperties {
  return lying ? { left: top, top: 0, width: height, height: '100%' } : { top, height }
}
/** One lying row's width: an icon row (collapsed NavItem, 36 px) plus a gap. */
const LYING_PITCH = 40

function ColumnRow({ id, label, editing, live, collapsed, chip, faded, flash = false, top, height, onDragStart, light, onLightPointerDown, onLightKey, children }: {
  id: string; label: string; editing: boolean; live: boolean; collapsed: boolean; chip: boolean; faded: boolean; top: number; height: number
  /** Note 180: just added past a fold that opened for it, briefly lit grey. */
  flash?: boolean
  onDragStart: (e: DragEvent) => void
  /** Checkpoint 70: the row moves outside Edit layout (desktop, not a fixed row). */
  light: boolean
  onLightPointerDown: (e: ReactPointerEvent) => void
  onLightKey: (e: ReactKeyboardEvent) => void
  children: ReactNode
}) {
  const kbd = useLayoutItemProps(id, 'sidebar', label)
  const lying = useContext(LyingContext)
  return (
    <div
      data-column-row={id}
      className={`absolute ${lying ? '' : 'inset-x-0'} transition-[top,left] duration-150 motion-reduce:transition-none ${editing ? 'group/edit' : light ? 'group/light' : ''}`}
      style={rowBox(lying, top, height)}
    >
      {/* While editing `kbd` makes this a focusable button with its keyboard
          path (Space, arrows, Delete, Shift+F10); lint cannot see the spread role. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        {...kbd}
        draggable={editing}
        onDragStart={editing ? onDragStart : undefined}
        // Outside Edit layout a movable row picks up after an 8px press-and-move
        // (note 62); the browser's own link drag is held back so it cannot start first.
        onDragStartCapture={light ? e => e.preventDefault() : undefined}
        onPointerDown={light ? onLightPointerDown : undefined}
        // Checkpoint 87: in edit mode the keyboard path from `kbd` (Space, arrows,
        // Delete, Shift+F10). This prop used to replace it with `undefined`.
        onKeyDown={light ? onLightKey : 'onKeyDown' in kbd ? kbd.onKeyDown : undefined}
        className={`absolute inset-0 flex items-center outline-none ${
          chip ? 'rounded-md border border-border bg-bg' : ''} ${
          // Checkpoint 116: in the icon strip the chip's border took 2px, so
          // the row's padding pushed its icon 1px right; centred instead.
          chip && collapsed ? '[&_.nav-item]:!px-0 [&_.nav-item]:justify-center' : ''} ${
          faded ? 'opacity-40' : ''
        } ${flash ? 'rounded-md bg-text/10 transition-colors duration-700' : ''} ${editing ? 'rounded-lg cursor-grab active:cursor-grabbing [&_*]:cursor-grab hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-accent data-[held]:ring-2 data-[held]:ring-accent data-[held]:bg-accent-subtle' : ''}`}
      >
        {/* Collapsed, the row's arrows take its left edge, so no grip there. */}
        {editing && !collapsed && <GripVertical size={13} aria-hidden="true" className="absolute left-0 top-1/2 -translate-y-1/2 z-10 text-muted opacity-0 group-hover/edit:opacity-100 pointer-events-none" />}
        {/* Note 69: the Sessions list's grip (⠿), on hover and keyboard focus only. */}
        {/* Note 125: the grip shows the open hand (grab) under the pointer;
            the rest of the row keeps its own pointer; a drag shows grabbing. */}
        {light && !collapsed && <GripVertical size={10} aria-hidden="true" data-testid="sidebar-light-grip" className="absolute -left-px top-1/2 -translate-y-1/2 z-10 text-muted opacity-0 group-hover/light:opacity-100 group-has-[:focus-visible]/light:opacity-100 cursor-grab" />}
        {/* While editing, the content moves right of the drag grip, so the grip
            never touches the row's icon (the controls matter in edit mode).
            Checkpoint 113 (cp112 test F2): the row gives back its right
            padding instead, so the longest label ("Account and settings")
            still shows in full, as in normal view. */}
        <div data-column-row-content className={`w-full ${editing && !collapsed ? 'pl-3 [&_.nav-item]:!pr-0.5' : ''} ${live ? '[&_*]:pointer-events-none' : ''}`} {...(live ? { inert: '' } : {})}>
          {children}
        </div>
      </div>
      {editing && <ItemMoreButton id={id} zone="sidebar" label={label} narrow={collapsed} />}
    </div>
  )
}

export function SidebarColumn({ groups, renderRow, renderHeader, collapsed, labelOf, groupTitle, renderOverflowRow = renderRow, skip: skipProp, isActive = () => false, hasBadge = () => false }: {
  groups: readonly RailGroup[]
  /** Checkpoint 80 (note 173): the page or app on screen, kept past a fold. */
  isActive?: (id: string) => boolean
  /** Note 182: whether a row shows a badge, for the dot on Show more. */
  hasBadge?: (id: string) => boolean
  /** Note 91: rows a setting hides for now (Discover). The rows below close up
   *  on screen; nothing is saved, so the row comes back to its place. */
  skip?: (id: string) => boolean
  /** One page, app, Mate, session or widget row. */
  renderRow: (id: string) => ReactNode
  /** A group's title row. */
  renderHeader: (group: RailGroup) => ReactNode
  collapsed: boolean
  /** Names for announcements. */
  labelOf: (id: string) => string
  /** A group's name for assistive tech (the untitled first group has one too). */
  groupTitle: (group: RailGroup) => string
  /** One row as the More panel lists it (with its label, even when the
   *  sidebar is collapsed). Defaults to `renderRow`. */
  renderOverflowRow?: (id: string) => ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Edit mode is on (`live`), and the rows can be edited (`editing`): not in
  // option 2, whose window is locked behind its list.
  const live = useLayoutEditing()
  const editing = useCanvasEditing()
  const gridVars = useGridVarsClass()
  const dragOnly = useDragOnlyEditing()
  const minimal = useGridStyle() === 'minimal'
  const tilesLine = useTilesPanel()
  const phone = useIsMobile()
  const rows = useSidebarRows()
  const ids = columnIdsOf(groups)
  // Checkpoint 98 (Muna): a sidebar All in top bar emptied and an item
  // brought back holds only its items, from the top: no group titles, no "+"
  // (navRail.tsx drops the header's collapse button and the foot).
  const bare = useBareAreas().sidebar && !phone
  const barEdges = useBarEdges()
  // Checkpoint 107: on the top or bottom edge the column lies down (one row).
  const lying = !phone && ['top', 'bottom'].includes(barEdges.sidebar)
  // Checkpoint 110 (cp109 test F1): sharing its row or column with another
  // bar (side by side), the sidebar has about half its room, so even while
  // editing the rows that do not fit go behind its More, as every other bar's
  // do; the foot rows (Terminal, Account and settings) stay on screen.
  useBarOrder(); useBarBeside()
  const shared = !phone && barRowsOnEdge(barEdges.sidebar).some(r => r.length > 1 && r.includes('sidebar'))
  const fold = !live || shared
  const skip = bare ? (id: string) => isHeaderId(id) || (skipProp?.(id) ?? false) : skipProp
  // Window toggles placed in the sidebar (the terminal, by default) are drawn
  // in the column just above the foot rows, so "You" stays last, as in
  // production Crew. They are not rail rows, so moves still go through `ids`.
  const tools = useShellPlacement().side
  const footAt = ids.findIndex(isFootItem)
  const drawIds = tools.length === 0 ? ids
    : footAt < 0 ? [...ids, ...tools] : [...ids.slice(0, footAt), ...tools, ...ids.slice(footAt)]
  // Checkpoint 102: a tool row given its own row (New session at the top of
  // First experience - sessions) sits there, not at the foot.
  const isFoot = (id: string) => isFootItem(id) || (tools.includes(id) && !(id in rows))
  registerSidebarGroups(groups)
  // Checkpoint 99 (cp98 test F1): gone from screen, its groups go stale.
  useEffect(() => () => forgetSidebarGroups(), [])
  // Checkpoint 80 (notes 170-174): the Apps section folds after 6 apps.
  const [appsExpanded, setAppsExpandedState] = useAppsExpanded()
  const appsGroup = groups.find(g => g.id === APPS_GROUP_ID)
  const appsItems = (appsGroup?.items ?? []).filter(id => !isFoot(id) && !isWidgetItem(id) && !(skip?.(id) ?? false))
  const [flash, setFlash] = useState<string | null>(null)
  useEffect(() => {
    if (!flash) return
    const t = window.setTimeout(() => setFlash(null), 1400)
    return () => window.clearTimeout(t)
  }, [flash])
  // Note 79: a row that left the column closes up (closeSidebarHoles). Read
  // from the list as last drawn, so it works for every way an item leaves.
  const lastIds = useRef<string[] | null>(null)
  const idsKey = ids.join('\n')
  useEffect(() => {
    const before = lastIds.current
    lastIds.current = ids
    if (!before) return
    const gone = before.filter(id => !ids.includes(id))
    if (gone.length) closeSidebarHoles(before, gone)
    // Note 180: an app added while Apps is folded, past the fold: the
    // section unfolds and the new row is briefly lit, so it is seen.
    const added = ids.filter(id => !before.includes(id))
    if (!live && added.length && !appsExpanded && canFold(appsItems.length, APPS_FOLD_LIMIT)) {
      const past = columnOrder(appsItems).slice(APPS_FOLD_LIMIT)
      const hit = added.find(id => past.includes(id))
      if (hit) { setAppsExpandedState(true); setFlash(hit) }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey])

  // How many rows fit in the sidebar's scroll frame, and how tall one is.
  const lyingRef = useRef(false)
  lyingRef.current = lying
  const [pitch, setPitch] = useState(DEFAULT_PITCH)
  const [frame, setFrame] = useState(0)
  const measureRef = useRef<() => void>(() => {})
  useLayoutEffect(() => {
    const el = ref.current
    const parent = el?.closest<HTMLElement>('[data-sidebar-scroll]')
    if (!el || !parent) return
    const measure = () => {
      // Checkpoint 107: lying on the top or bottom edge, the frame is the row's width.
      if (lyingRef.current) { setFrame(parent.clientWidth); setPitch(LYING_PITCH); return }
      setFrame(parent.clientHeight)
      // Measure the TALLEST row's content, never the drag grip that edit mode
      // adds as each row's first child (13px). The first row is often a short
      // widget (Back/Forward), and spacing every row by it leaves the taller
      // ones (the Crews chip, search, pages) touching.
      // Note 139: only each row's own first box counts. The Bots row also
      // holds its starred Bots list below it; counting that gave every row
      // the Bots row's height after any re-measure (a resize, collapse, band
      // switch), which spread the rows out and pushed them into "N more".
      // Checkpoint 97: production's foot (Customize, Account & Settings and the
      // links in one row) is taller on purpose; it takes extra height instead.
      const heights = [...el.querySelectorAll<HTMLElement>('[data-column-row]:not([data-column-row="shell:profile"]) [data-rail-item]')]
        .map(r => (r.firstElementChild ?? r).getBoundingClientRect().height)
        .filter(h => h > 0)
      const content = el.querySelector<HTMLElement>('[data-column-row] [data-column-row-content]')
      const h = heights.length ? Math.max(...heights) : content?.getBoundingClientRect().height
      if (h && h > 0) setPitch(Math.round(h) + 2)
    }
    measureRef.current = measure
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(parent)
    // Note 139: the window resizing does not always resize the scroll frame
    // in a way the observer sees (it can settle a frame later), so measure on
    // it too.
    window.addEventListener('resize', measure)
    return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
  }, [collapsed, lying])
  const n = frame > 0 ? Math.max(1, Math.floor(frame / pitch)) : Math.max(16, ids.length)
  // Note 90: a row taller than the pitch (Bots with its starred Bots under it)
  // takes the extra height, and the rows below move down by it, so nothing
  // overlaps. Measured each render, set only when it changed.
  const [extra, setExtra] = useState<Record<string, number>>({})
  // Note 223: the pitch `extra` was measured against.
  const extraPitch = useRef(pitch)
  // Runs after every render (like the pitch measure below): it only sets state
  // when a row's extra height changed, so it settles after one extra render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const next: Record<string, number> = {}
    // Note 222: a tall row moved into "⋯ More" is not drawn, so it cannot be
    // measured; it keeps its last height. Dropping it gave the column room
    // for it again, which drew it, which measured it, which moved it back
    // into More: an endless loop (React error 185) in short windows.
    // Note 223: it keeps its last HEIGHT, so its extra follows a new pitch. On
    // a fresh load the first measure ran at the 34px default pitch, every 36px
    // row read 4px "too tall", and rows in More kept that 4px after the pitch
    // became 38: the 4px above Sessions sent Sessions into More at 300px.
    if (!live) for (const id of more) {
      const kept = (extra[id] ?? 0) + extraPitch.current - pitch
      if (extra[id] && kept > 1) next[id] = kept
    }
    extraPitch.current = pitch
    if (!live) for (const el of ref.current?.querySelectorAll<HTMLElement>('[data-column-row]') ?? []) {
      const h = el.querySelector<HTMLElement>('[data-column-row-content]')?.getBoundingClientRect().height ?? 0
      const more = Math.ceil(h) - (pitch - 2)
      if (more > 1) next[el.dataset.columnRow ?? ''] = more
    }
    const same = Object.keys(next).length === Object.keys(extra).length && Object.entries(next).every(([k, v]) => extra[k] === v)
    if (!same) setExtra(next)
  })
  // Note 116: a row whose content changes height without a render here (the
  // starred Bots list folding or unfolding, which animates) is measured again
  // when it settles, so the rows below never overlap it or keep a stale gap,
  // and no false "N more" appears.
  const [, setResized] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let raf = 0
    // Note 139: content that arrives late (the starred Bots list) or changes
    // size (a band switch restyles the rows) measures the pitch and frame again.
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { measureRef.current(); setResized(t => t + 1) }) })
    const watch = () => { ro.disconnect(); for (const c of el.querySelectorAll('[data-column-row-content]')) ro.observe(c) }
    watch()
    const mo = new MutationObserver(watch)
    mo.observe(el, { childList: true, subtree: true })
    return () => { ro.disconnect(); mo.disconnect(); cancelAnimationFrame(raf) }
  }, [])
  useEffect(() => { setSidebarRowCount(n) }, [n])

  // The drag hovering this column: the row it would land on, and its id
  // (null for a drag from elsewhere, such as a Mate from the Mates page).
  const [hover, setHover] = useState<{ id: string | null; row: number } | null>(null)
  useEffect(() => {
    const clear = () => setHover(null)
    window.addEventListener('dragend', clear)
    window.addEventListener('drop', clear)
    return () => { window.removeEventListener('dragend', clear); window.removeEventListener('drop', clear) }
  }, [])
  // Checkpoint 98: a bare sidebar's items close up to its top, however they
  // came in (Add, Move to, a drop); not mid-drag.
  const rowsKey = JSON.stringify(rows)
  useEffect(() => { if (bare && !hover) packSidebarRows(drawIds, n) }, [bare, hover, idsKey, rowsKey, n]) // eslint-disable-line react-hooks/exhaustive-deps

  // Checkpoint 70: a drag outside Edit layout. `light` is one of this
  // column's rows being moved by the pointer; `nativeLight` a Bot dragged
  // from the Bots page; `preview` a session dragged from the Sessions list.
  const [light, setLight] = useState<{ id: string; x: number; y: number } | null>(null)
  const [nativeLight, setNativeLight] = useState<{ id: string | null; y: number } | null>(null)
  const preview = useSidebarDropPreview()
  useEffect(() => {
    const clear = () => setNativeLight(null)
    window.addEventListener('dragend', clear)
    window.addEventListener('drop', clear)
    return () => { window.removeEventListener('dragend', clear); window.removeEventListener('drop', clear) }
  }, [])

  const at = hover?.id && !tools.includes(hover.id)
    ? { ...resolveColumn(drawIds, rows, n), ...pushAsideInColumn(ids.includes(hover.id) ? ids : [...ids, hover.id], rows, n, hover.id, hover.row) }
    : resolveColumn(drawIds, rows, n)
  const skipped = skip ? drawIds.filter(skip) : []
  for (const g of [...skipped].sort((a, b) => at[b] - at[a])) {
    const byRow = new Map(drawIds.filter(x => !skipped.includes(x)).map(x => [at[x], x]))
    for (let r = at[g] + 1; byRow.has(r); r++) at[byRow.get(r)!] = r - 1
    at[g] = -1
  }
  // Checkpoint 80: outside Edit layout the Apps section shows its first 6
  // apps (in the column's order) and folds the rest behind "Show N more",
  // when 2 or more would be hidden. The open app stays shown. Hidden rows
  // close up like a skipped one, and the Show more row takes the row just
  // below the section's last shown app, moving the rows touching it down one.
  const preFold = { ...at }
  const appsRows = !live && !phone ? appsItems.filter(id => at[id] >= 0).sort((a, b) => at[a] - at[b]) : []
  const appsFoldable = canFold(appsRows.length, APPS_FOLD_LIMIT)
  const folded = foldedRows(appsRows, APPS_FOLD_LIMIT, appsExpanded, isActive)
  for (const g of [...folded].sort((a, b) => at[b] - at[a])) {
    const byRow = new Map(drawIds.filter(x => at[x] >= 0 && x !== g).map(x => [at[x], x]))
    for (let r = at[g] + 1; byRow.has(r); r++) at[byRow.get(r)!] = r - 1
    at[g] = -1
  }
  if (appsFoldable) {
    const foldAt = Math.max(...appsRows.filter(id => !folded.includes(id)).map(id => at[id])) + 1
    const byRow = new Map(drawIds.filter(x => at[x] >= 0).map(x => [at[x], x]))
    const run: string[] = []
    for (let r = foldAt; byRow.has(r); r++) run.push(byRow.get(r)!)
    for (const x of run) at[x] += 1
    at[FOLD_ROW] = foldAt
  }
  const colIds = appsFoldable ? [...drawIds, FOLD_ROW] : drawIds
  const foldedBadge = folded.some(hasBadge)
  const toggleApps = () => {
    const next = !appsExpanded
    setAppsExpandedState(next)
    announceLayout(next ? i18nT('nav.apps_unfolded', { count: folded.length }) : i18nT('nav.apps_folded'))
  }
  // Round 1 (Slack's narrow bar): outside edit mode, rows that do not fit the
  // sidebar's height go into a "More" control at the end of the column, which
  // opens a panel beside the sidebar. The foot rows (status, the bell, "You")
  // stay on screen below it. While editing, every row is drawn (the frame
  // scrolls) so each one can still be dragged.
  // The rows that fit below the drop host's 24px bottom padding.
  const extraSum = drawIds.reduce((a, id) => a + (extra[id] ?? 0), 0)
  /** Note 222: the extra height of the rows above row `r` (those that stay on screen). */
  const extraAbove = (r: number) => drawIds.reduce((a, id) => (extra[id] && at[id] >= 0 && at[id] < r ? a + extra[id] : a), 0)
  // Note 135: the drop host keeps 24px below the rows only while editing.
  const bottomPad = live ? 24 : 4
  const fit = Math.max(1, Math.floor((frame - bottomPad - extraSum) / pitch))
  // Only the body rows count: the foot rows ("You", the terminal) follow the
  // column's end, so on their own they never push a row into More. (They
  // did before checkpoint 56, which hid the last Apps rows with room to spare.)
  const order = colIds.filter(id => !folded.includes(id) && !skipped.includes(id)).sort((a, b) => at[a] - at[b])
  const foot = order.filter(isFoot)
  const bodyEnd = order.filter(id => !isFoot(id)).reduce((m, id) => Math.max(m, (at[id] ?? 0) + 1), 0)
  const overflow = fold && frame > 0 && bodyEnd + foot.length > fit
  const more: string[] = []
  let moreRow = -1
  if (overflow) {
    // Note 222: only the rows kept above More take their extra height, so a
    // tall row that went into More gives its room back to the rows above it.
    moreRow = Math.max(0, Math.floor((frame - bottomPad) / pitch) - 1 - foot.length)
    while (moreRow > 0 && moreRow + 1 + foot.length > Math.floor((frame - bottomPad - extraAbove(moreRow)) / pitch)) moreRow--
    // Note 178b: a Show more row that lands in the More panel: the panel
    // lists that section unfolded (it is tall and scrolls).
    for (const id of order) if (!isFoot(id) && at[id] >= moreRow) more.push(...(id === FOLD_ROW ? folded : [id]))
    foot.forEach((id, i) => { at[id] = moreRow + 1 + i })
  } else if (fold && frame > 0) {
    // Everything fits: the foot rows sit at the bottom of what is on screen.
    foot.forEach((id, i) => { if (at[id] >= fit - foot.length + i) at[id] = Math.max(bodyEnd + i, fit - foot.length + i) })
  }
  const shown = (id: string) => !more.includes(id) && !skipped.includes(id) && !(folded.includes(id) && at[id] < 0)
  const foldShown = appsFoldable && !more.includes(FOLD_ROW) && !(overflow && at[FOLD_ROW] >= moreRow)
  // Note 118: the phone drawer follows these rows, in this order (with the
  // folded apps in their places: the drawer folds on its own).
  const drawerKey = [...drawIds].sort((a, b) => preFold[a] - preFold[b]).filter(id => !isHeaderId(id) && !skipped.includes(id)).join('\n')
  useEffect(() => { if (!phone && !live) writePhoneDrawerOrder(drawerKey ? drawerKey.split('\n') : []) }, [drawerKey, phone, live])
  // Note 222: rows in More are not drawn, so they add no height (the column
  // was taller than its frame and scrolled the top rows under the header).
  const last = overflow || (fold && frame > 0) ? Math.max(fit - 1, ...colIds.filter(id => !more.includes(id) && (id !== FOLD_ROW || foldShown)).map(id => at[id] ?? 0)) : Math.max(n - 1, ...colIds.map(id => at[id] ?? 0))
  // Note 179: in Edit layout every app is drawn, and the rows from the first
  // app behind the fold down sit FOLD_GAP lower, making room for the line.
  const editApps = live ? appsItems.filter(id => at[id] !== undefined && at[id] >= 0).sort((a, b) => at[a] - at[b]) : []
  const foldEditRow = canFold(editApps.length, APPS_FOLD_LIMIT) ? at[editApps[APPS_FOLD_LIMIT]] : -1
  /** The top of row `r`, with the extra height of the taller rows above it. */
  const yOf = (r: number) => r * pitch + (foldEditRow >= 0 && r >= foldEditRow ? FOLD_GAP : 0)
    + drawIds.reduce((sum, x) => (extra[x] && at[x] >= 0 && at[x] < r && !more.includes(x) ? sum + extra[x] : sum), 0)
  const rowH = (id: string) => pitch + (extra[id] ?? 0)
  // Note 135: outside Edit layout the foot rows (Terminal, Account &
  // Settings) sit at the very bottom of the sidebar, with no empty rows below.
  const anchorFoot = fold && frame > 0
  const footTop = (id: string) => frame - bottomPad - (foot.length - foot.indexOf(id)) * pitch
  const topOfRow = (id: string) => (anchorFoot && foot.includes(id) ? Math.max(yOf(at[id]), footTop(id)) : yOf(at[id]))
  const height = anchorFoot ? Math.max(yOf(last + 1), frame - bottomPad) : yOf(last + 1)

  /** Note 28: whether app `id` would land at or below the foot's top row. */
  const appBelowFoot = (id: string, row: number) => {
    if (!isSidebarApp(id)) return false
    const now = resolveColumn(drawIds, rows, n)
    const tops = drawIds.filter(x => x !== id && isFoot(x)).map(x => now[x] ?? Infinity)
    return tops.length > 0 && row >= Math.min(...tops)
  }
  const rowAt = (y: number) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return 0
    let row = 0
    while (row < last + 1 && yOf(row + 1) <= y - r.top) row++
    return row
  }
  /** Note 62/63: where a drop at pointer height `y` lands outside Edit layout:
   *  under `after` (null: the top), with the grey line's top. Null for no
   *  move (dropped where it already is). */
  const lightTarget = (y: number, id: string | null): { after: string | null; line: number } | null => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return null
    const list = lightOrder(groups).filter(x => x !== id && shown(x) && at[x] !== undefined)
    if (list.length === 0) return { after: null, line: 0 }
    const before = list.find(x => r.top + yOf(at[x]) + rowH(x) / 2 > y)
    const after = before ? list[list.indexOf(before) - 1] ?? null : list[list.length - 1]
    if (id && ids.includes(id)) {
      const all = lightOrder(groups)
      if ((all[all.indexOf(id) - 1] ?? null) === after) return null
    }
    const line = before ? yOf(at[before]) - 1 : yOf(at[after!]) + rowH(after!) - 1
    return { after, line: Math.max(0, line) }
  }
  /** Put `id` under `after` and say so with Undo (note 65). New to the
   *  sidebar: it is added first, as the old drop did. */
  const commitLight = (id: string, after0: string | null) => {
    const before = snapshotLayout()
    // Note 180: a drop at the end of a folded Apps section (on Show more)
    // lands as its last shown app, not past the fold where it would hide.
    let after = after0
    const capped = appsRows.filter(x => !folded.includes(x) && x !== id).slice(0, APPS_FOLD_LIMIT)
    if (folded.length && after && capped.length >= APPS_FOLD_LIMIT && capped.indexOf(after) === APPS_FOLD_LIMIT - 1) after = capped[APPS_FOLD_LIMIT - 2]
    let kind: SidebarChange = 'moved'
    if (!ids.includes(id)) {
      kind = 'added'
      if (isWidgetItem(id)) moveItem(id, 'sidebar')
      else {
        removeFromBars(id)
        updateRail(l => insertPin(l, id, groups[0]?.id ?? '', null))
        setSidebarMembership(id, true)
      }
    }
    if (moveInSidebarList(groups, id, after) || kind === 'added') noteSidebarChange(labelOf(id), before, kind)
  }
  // Sessions dragged from the Sessions list land through here (sidebarLightDrop.ts).
  useEffect(() => {
    if (live || phone) return
    registerSidebarDropper((id, y) => {
      if (!ref.current) return false
      const t = lightTarget(y, id)
      if (t || !ids.includes(id)) commitLight(id, t?.after ?? lightOrder(groups).filter(x => !isHeaderId(x)).pop() ?? null)
      return true
    })
    return () => registerSidebarDropper(null)
  })

  /** Note 62: press a movable row and move 8px to pick it up; Escape cancels. */
  const startLight = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0 || e.pointerType === 'touch' || e.metaKey || e.ctrlKey || e.shiftKey) return
    // Not from a field (renaming) or a list that drags by itself (starred Bots).
    if ((e.target as Element).closest('input, textarea, select, [contenteditable="true"], [data-dock-mate-row]')) return
    // Note 102: only the row's own movable item, never a section title (or a
    // title's text that a neighbouring row's box reaches under).
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-column-row]')?.getAttribute('data-column-row')
    if (!isLightMovable(id) || (hit && hit !== id) || (e.target as Element).closest('[data-column-row]')?.getAttribute('data-column-row') !== id) return
    const sx = e.clientX
    const sy = e.clientY
    let on = false
    let cancelled = false
    const done = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
      document.body.style.removeProperty('user-select')
      document.body.style.removeProperty('cursor')
      document.documentElement.classList.remove('mc-grabbing')
      setLight(null)
    }
    const move = (ev: PointerEvent) => {
      if (cancelled) return
      if (!on) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < LIGHT_DRAG_PX) return
        on = true
        document.body.style.userSelect = 'none'
        document.body.style.cursor = 'grabbing'
        document.documentElement.classList.add('mc-grabbing')
        window.getSelection()?.removeAllRanges()
      }
      setLight({ id, x: ev.clientX, y: ev.clientY })
    }
    const up = (ev: PointerEvent) => {
      done()
      if (!on) return
      swallowNextClick()
      if (cancelled) return
      const t = lightTarget(ev.clientY, id)
      if (t) commitLight(id, t.after)
    }
    const cancel = () => { done() }
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !on) return
      ev.preventDefault()
      ev.stopPropagation()
      cancelled = true
      setLight(null)
      document.body.style.removeProperty('cursor')
      document.documentElement.classList.remove('mc-grabbing')
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
  }
  /** Note 64: ⌘/Ctrl+Shift+↑/↓ moves a focused row one step. */
  const lightKey = (e: ReactKeyboardEvent, id: string) => {
    if (!(e.metaKey || e.ctrlKey) || !e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    e.preventDefault()
    e.stopPropagation()
    const before = snapshotLayout()
    // Note 180: a step down past the Apps fold unfolds it, so the row stays in view.
    const shownApps = appsRows.filter(x => !folded.includes(x))
    if (folded.length && e.key === 'ArrowDown' && shownApps.indexOf(id) >= APPS_FOLD_LIMIT - 1) setAppsExpandedState(true)
    if (lightStep(groups, id, e.key === 'ArrowUp' ? -1 : 1)) {
      noteSidebarChange(labelOf(id), before, 'moved')
      announceLayout(i18nT('nav.sidebar_item_moved', { item: labelOf(id) }))
      // Note 107: across a section the row is drawn anew; keep focus on it.
      const back = () => {
        const row = ref.current?.querySelector(`[data-column-row="${CSS.escape(id)}"]`)
        if (row && !row.contains(document.activeElement)) row.querySelector<HTMLElement>('a[href], button, [tabindex="0"]')?.focus()
      }
      requestAnimationFrame(() => requestAnimationFrame(back))
    }
  }

  // Option 2's locked window takes no drops; outside edit mode the column
  // still takes a Mate or session dragged from its page.
  const accepts = (e: DragEvent) => (editing || !live) && e.dataTransfer.types.includes(RAIL_PIN_MIME)
  const onDragOver = (e: DragEvent) => {
    if (!accepts(e)) return
    e.preventDefault()
    // The column handles this drop; the sidebar's older drop handlers must not too.
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    if (!live) {
      // Note 63: outside Edit layout, a Bot from the Bots page shows the grey line.
      const y = e.clientY
      if (nativeLight?.y !== y) setNativeLight({ id: readChromeDrag().id, y })
      return
    }
    const id = readChromeDrag().id ?? draggingHeader.current
    const row = id ? underTitle(rowAt(e.clientY), id) : rowAt(e.clientY)
    // Note 28: an app at or below the foot's top row (Terminal, "You"): no
    // landing spot, and the browser's not-allowed pointer (⊘).
    if (id && appBelowFoot(id, row)) { e.dataTransfer.dropEffect = 'none'; if (hover) setHover(null); return }
    if (hover?.row !== row || hover?.id !== id) setHover({ id, row })
  }
  // Checkpoint 121 (Muna): a row dropped on a section's title lands just under
  // it, inside that section, instead of taking the title's row (which put it
  // at the end of the section above).
  /** The user section a drawn row falls in (below its title, above the next title). */
  function sectionAtRow(row: number): string | null {
    const titled = groups.filter(g => g.id !== FALLBACK_GROUP_ID || g.title).map(g => ({ id: g.id, row: at[`rail-group:${g.id}`] })).filter(x => x.row !== undefined).sort((a, b) => a.row - b.row)
    const i = titled.findIndex((x, j) => x.row < row && (j === titled.length - 1 || titled[j + 1].row >= row))
    return i >= 0 && isUserSection(titled[i].id) ? titled[i].id : null
  }
  function underTitle(row: number, id: string): number {
    if (isHeaderId(id)) return row
    const title = Object.keys(at).find(x => isHeaderId(x) && at[x] === row)
    return title ? row + 1 : row
  }
  const onDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) { setHover(null); setNativeLight(null) }
  }
  const onDrop = (e: DragEvent) => {
    if (!accepts(e)) return
    e.preventDefault()
    e.stopPropagation()
    setHover(null)
    const id = e.dataTransfer.getData(RAIL_PIN_MIME)
    setNativeLight(null)
    if (!live && id && !isWindowToggle(id) && id !== LOGO_ITEM) {
      // Note 63: the same list rule as a row moved in the sidebar.
      const t = lightTarget(e.clientY, id)
      if (t || !ids.includes(id)) commitLight(id, t?.after ?? lightOrder(groups).filter(x => !isHeaderId(x)).pop() ?? null)
      return
    }
    if (!id || appBelowFoot(id, rowAt(e.clientY))) return
    // Checkpoint 120: a user section's title moves the whole section.
    if (isHeaderId(id) && isUserSection(id.slice(HEADER_PREFIX.length))) {
      if (moveSectionToward(groups, id.slice(HEADER_PREFIX.length), rowAt(e.clientY))) announceLayout(i18nT('nav.layout_moved', { item: labelOf(id), place: zoneLabel('sidebar') }))
      return
    }
    // Window toggles have their own tool rows at the sidebar's foot; the logo
    // goes back to the sidebar's head.
    if (isWindowToggle(id) || id === LOGO_ITEM) { moveItem(id, 'sidebar'); announceLayout(i18nT('nav.layout_moved', { item: labelOf(id), place: zoneLabel('sidebar') })); return }
    const row = underTitle(rowAt(e.clientY), id)
    // Checkpoint 121 (Muna): a drop inside a user section (under its title,
    // or among its rows) joins that section. The section is read from the
    // rows as drawn, the same as the drop outline.
    // shortcut: it joins at the section's end, not the exact row; the
    // column's stored rows can sit one off the drawn ones after a section
    // move, so the exact row is not trusted here. Fix that drift to drop exactly.
    const into = sectionAtRow(row)
    if (into && fitsSection(id) && !isHeaderId(id)) {
      if (!ids.includes(id)) { removeFromBars(id); updateRail(l => insertPin(l, id, into, null)); setSidebarMembership(id, true) }
      moveToSection(groups, id, into)
      announceLayout(i18nT('nav.layout_moved', { item: labelOf(id), place: groupTitle(groups.find(g => g.id === into)!) }))
      return
    }
    if (!ids.includes(id) && !isHeaderId(id)) {
      // Coming in from a bar, the panel or another page.
      if (isWidgetItem(id)) moveItem(id, 'sidebar')
      else {
        removeFromBars(id)
        updateRail(l => insertPin(l, id, groups[0]?.id ?? '', null))
        setSidebarMembership(id, true)
      }
    }
    const all = ids.includes(id) ? ids : [...ids, id]
    commitColumn(groups, all, placeInSidebar(all, id, row))
    announceLayout(i18nT('nav.layout_moved', { item: labelOf(id), place: zoneLabel('sidebar') }))
  }

  // A group title drags within the sidebar only, so it is not offered to the bars.
  const draggingHeader = useRef<string | null>(null)
  const startHeaderDrag = (e: DragEvent, id: string) => {
    e.dataTransfer.setData(RAIL_PIN_MIME, id)
    e.dataTransfer.effectAllowed = 'move'
    draggingHeader.current = id
    const clear = () => { draggingHeader.current = null; window.removeEventListener('dragend', clear, true) }
    window.addEventListener('dragend', clear, true)
  }

  // Option 1: the "+" sits in the first free row after the column's last
  // row (the foot rows, such as "You", aside), where an added item goes.
  let addRow = -1
  // Checkpoint 104: the First experience sidebars keep their "+", the only
  // way 1a has to add an item (cp102 test).
  if (dragOnly && !hover && (!bare || isFirstStart())) {
    const taken = new Set(drawIds.map(id => at[id]))
    addRow = ids.filter(id => !isFootItem(id)).reduce((m, id) => Math.max(m, (at[id] ?? -1) + 1), 0)
    while (taken.has(addRow)) addRow++
  }

  const groupOfHeader = (id: string) => groups.find(g => `rail-group:${g.id}` === id)
  // Rows grouped for assistive tech: each group is a named group, holding its
  // title row and its rows. A group's rows always sit together in the column
  // (membership follows the column), so the groups are listed top to bottom.
  const topOf = (g: RailGroup) => Math.min(...columnIdsOf([g]).map(id => (at[id] ?? -1) >= 0 ? at[id] : Number.MAX_SAFE_INTEGER))
  const ordered = [...groups].sort((a, b) => topOf(a) - topOf(b))

  const row = (id: string) => {
    if (hover?.id === id && !ids.includes(id)) return null
    const header = isHeaderId(id) ? groupOfHeader(id) : undefined
    return (
      <ColumnRow
        key={id}
        id={id}
        label={header ? groupTitle(header) : labelOf(id)}
        editing={editing}
        live={live}
        collapsed={collapsed}
        // Option 1: each row an outlined chip, like option 3's drawing.
        chip={dragOnly && !header && !CHIPLESS.has(id)}
        faded={hover?.id === id || light?.id === id}
        flash={flash === id}
        top={topOfRow(id)}
        height={rowH(id) - 2}
        onDragStart={e => (header ? startHeaderDrag(e, id) : startItemDrag(e, id))}
        light={!live && !phone && isLightMovable(id)}
        onLightPointerDown={e => startLight(e, id)}
        onLightKey={e => lightKey(e, id)}
      >
        {header ? renderHeader(header) : renderRow(id)}
      </ColumnRow>
    )
  }

  return (
    <LyingContext.Provider value={lying}>
    {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- a drop target; every move also has the panel's menu and Move up / Move down (WCAG 2.5.7) */}
    <div
      ref={ref}
      data-sidebar-column
      // Note 126: titles and row names cannot be text-selected.
      className={`relative select-none ${gridVars}`}
      style={lying ? { width: height, height: LYING_PITCH } : { height }}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* The rows, only while something is being dragged: the same neutral
          drafting grid the bars show. */}
      {editing && hover && (foldEditRow >= 0
        ? [{ top: 0, height: yOf(foldEditRow) - FOLD_GAP }, { top: yOf(foldEditRow), bottom: 0 }]
        : [{ top: 0, bottom: 0 }]).map((box, i) => (
        <div
          key={i}
          aria-hidden="true"
          data-testid="sidebar-grid-rows"
          className="absolute inset-x-0 pointer-events-none"
          style={{ ...box, backgroundImage: minimal ? undefined : `linear-gradient(to bottom, ${GRID_LINE} 1px, transparent 1px)`, backgroundSize: `100% ${pitch}px`, boxShadow: `inset 1px 0 0 ${GRID_LINE}, inset -1px 0 0 ${GRID_LINE}, inset 0 -1px 0 ${GRID_LINE}` }}
        />
      ))}
      {editing && hover && (
        <span
          aria-hidden="true"
          data-testid="sidebar-grid-target"
          className="absolute inset-x-0 pointer-events-none transition-[top] duration-100 motion-reduce:transition-none"
          style={{ top: yOf(hover.id ? at[hover.id] : hover.row), height: pitch, background: GRID_FILL, boxShadow: tilesLine ? `inset 0 0 0 1px ${GRID_EDGE}, inset 0 2px 0 var(--accent)` : minimal ? `inset 0 2px 0 ${GRID_EDGE}` : `inset 0 0 0 1px ${GRID_EDGE}` }}
        />
      )}
      {/* Checkpoint 121 (Muna): a drop spot inside a user section outlines that
          whole section, title to the spot, so it reads as landing in it. A
          built-in page cannot go in: a dashed outline and the reason instead.
          The look (accent outline, dashed when refused) is my pick, no source. */}
      {editing && hover && (() => {
        const secId = sectionAtRow(hover.row)
        const sec = secId ? { g: groups.find(g => g.id === secId)!, row: at[`rail-group:${secId}`] } : null
        if (!sec || !hover.id || isHeaderId(hover.id)) return null
        const ok = fitsSection(hover.id)
        const last = Math.max(hover.row, ...sec.g.items.map(x => at[x] ?? -1).filter(r => r < Number.MAX_SAFE_INTEGER))
        const top = yOf(sec.row), bottom = yOf(last) + pitch
        return (
          <div aria-hidden="true" data-testid="sidebar-section-drop" data-ok={ok || undefined} className={`absolute inset-x-0 z-10 pointer-events-none rounded-lg border-2 ${ok ? 'border-accent bg-accent/5' : 'border-dashed border-text/40'}`} style={{ top: top - 2, height: bottom - top + 4 }}>
            {!ok && <span className="absolute right-1.5 top-1 rounded bg-bg-elevated px-1 text-[11px] text-muted">{i18nT('nav.rail_section_drop_no')}</span>}
          </div>
        )
      })()}
      {/* Note 63: one thin neutral grey line where a drop outside Edit layout lands. */}
      {(() => {
        const drag = light ? { id: light.id, y: light.y } : nativeLight ? { id: nativeLight.id, y: nativeLight.y } : preview
        const t = drag && !live ? lightTarget(drag.y, drag.id) : null
        return t ? <span aria-hidden="true" data-testid="sidebar-light-line" className="absolute left-2 right-2 z-20 h-0.5 rounded-full bg-text/70 pointer-events-none" style={{ top: t.line }} /> : null
      })()}
      {light && (
        <OverlayPortal>
          <div aria-hidden="true" data-testid="sidebar-light-ghost" className="pointer-events-none fixed z-[95] max-w-[220px] truncate rounded-md border border-border bg-bg-elevated px-2 py-1 text-[13px] text-text shadow-lg" style={{ left: light.x + 12, top: light.y - 14 }}>
            {labelOf(light.id)}
          </div>
        </OverlayPortal>
      )}
      {ordered.map(g => (
        // Note 127: a real box, not display:contents (Safari and VoiceOver
        // can drop a role from a display:contents element), laid over the
        // column so the rows inside keep their absolute spots.
        <div key={g.id} role="group" aria-label={groupTitle(g)} data-rail-group={g.id} className="pointer-events-none absolute inset-0 [&>*]:pointer-events-auto">
          {/* Checkpoint 80 (notes 172, 176, 177, 182): the Apps section's Show
              more row, in the Tab order right after its last shown app (before
              the foot rows that share the group, such as Account & Settings). */}
          {[...columnIdsOf([g]).filter(shown), ...(g.id === APPS_GROUP_ID && foldShown ? [FOLD_ROW] : [])].sort((a, b) => at[a] - at[b]).map(id => (id === FOLD_ROW ? (
            <div key={FOLD_ROW} data-testid="apps-fold" className={`absolute ${lying ? '' : 'inset-x-0'} flex items-center`} style={rowBox(lying, yOf(at[FOLD_ROW]), pitch - 2)}>
              <NavToggle collapsed={collapsed} expanded={appsExpanded} hiddenCount={folded.length} onClick={toggleApps} dot={foldedBadge} />
            </div>
          ) : row(id)))}
        </div>
      ))}
      {tools.filter(id => !ids.includes(id)).map(row)}
      {/* Note 179: Edit layout draws every app; a grey line marks the fold. */}
      {foldEditRow >= 0 && (
        <FoldLine className={`absolute ${collapsed ? 'left-1 right-1' : 'left-3 right-1'}`} compact={collapsed} style={{ top: yOf(foldEditRow) - FOLD_GAP - 2, height: FOLD_GAP + 2 }} />
      )}
      {addRow >= 0 && (
        <div className={`absolute ${lying ? '' : 'inset-x-0'} flex items-center ${collapsed ? 'justify-center' : 'pl-3'}`} style={rowBox(lying, yOf(addRow), pitch - 2)}>
          <AreaAddButton zone="sidebar" onAdd={id => moveInto(id, 'sidebar', addRow)} />
        </div>
      )}
      {more.length > 0 && (
        // Checkpoint 82 (note 215): a hidden app with a badge puts the dot on
        // "⋯ More" too, and the panel names the apps it lists.
        <SidebarMore ids={more} appIds={more.filter(id => appsItems.includes(id))} dot={more.some(id => appsItems.includes(id) && hasBadge(id))} top={yOf(moreRow)} height={pitch - 2} collapsed={collapsed} renderRow={renderOverflowRow} editing={editing} labelOf={labelOf} />
      )}
    </div>
    </LyingContext.Provider>
  )
}

/**
 * The sidebar's "More" control (round 1) and the panel it opens: a second
 * column beside the sidebar listing the rows that did not fit, as Slack's
 * narrow bar does. A panel, not a dropdown: it is as tall as the sidebar and
 * stays open until a row is opened, Escape, or a press outside. The control
 * is the Apps list's own "N more" toggle (appRail.tsx).
 */
/** Checkpoint 110: a row in the sidebar's More while editing: still a movable
 *  item (its keyboard path and its ⋯ menu, keyboardMove.tsx), as the bars'
 *  More lists keep theirs. shortcut: no pointer drag out of the list; the ⋯
 *  menu's Move to and Space + arrows move it; add drag if testers miss it. */
function MoreEditRow({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  const kbd = useLayoutItemProps(id, 'sidebar', label)
  return (
    <div className="group/edit relative flex items-center pr-8">
      <div {...kbd} className="relative min-w-0 flex-1 rounded-lg outline-none hover:bg-bg-hover focus-visible:ring-2 focus-visible:ring-accent data-[held]:ring-2 data-[held]:ring-accent">
        <div className="[&_*]:pointer-events-none" {...{ inert: '' }}>{children}</div>
      </div>
      <ItemMoreButton id={id} zone="sidebar" label={label} inRow />
    </div>
  )
}

function SidebarMore({ ids, appIds = [], dot = false, top, height, collapsed, renderRow, editing = false, labelOf }: {
  ids: readonly string[]; top: number; height: number; collapsed: boolean; renderRow: (id: string) => ReactNode
  /** Checkpoint 110: edit mode is on here; the rows stay movable. */
  editing?: boolean
  labelOf?: (id: string) => string
  /** Note 215: the listed rows that are apps, shown under an "Apps" heading. */
  appIds?: readonly string[]
  /** Note 215: a hidden app has a badge. */
  dot?: boolean
}) {
  const lying = useContext(LyingContext)
  const row = (id: string) => editing && labelOf ? <MoreEditRow id={id} label={labelOf(id)}>{renderRow(id)}</MoreEditRow> : renderRow(id)
  const [open, setOpen] = useState(false)
  const [box, setBox] = useState<{ left?: number; right?: number; top: number; bottom: number } | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const toggle = () => {
    if (open) { setOpen(false); return }
    // Beside the whole sidebar (its <nav>), else beside the control itself.
    const nav = (anchor.current?.closest('nav') ?? anchor.current)?.getBoundingClientRect()
    const a = anchor.current?.getBoundingClientRect()
    // Checkpoint 111 (cp110 test F2): the panel opens toward the page, on
    // whichever edge the sidebar is, and stays inside the window (a menu
    // stays on screen: Material menus, "position"). On the right edge it
    // opens to the sidebar's left; lying on the top or bottom, below or above.
    const W = window.innerWidth, H = window.innerHeight, PANEL = 240
    const edge = anchor.current?.closest('nav')?.getAttribute('data-edge') ?? 'left'
    const x = Math.min(Math.max(8, a?.left ?? 8), W - PANEL - 8)
    if (nav) setBox(edge === 'right' ? { right: Math.max(8, W - nav.left + 8), top: Math.max(8, nav.top), bottom: Math.max(8, H - nav.bottom) }
      : edge === 'top' ? { left: x, top: Math.min(nav.bottom + 8, H - 160), bottom: 8 }
        : edge === 'bottom' ? { left: x, top: 8, bottom: Math.min(H - nav.top + 8, H - 160) }
          : { left: Math.min(nav.right + 8, W - PANEL - 8), top: Math.max(8, nav.top), bottom: Math.max(8, H - nav.bottom) })
    setOpen(true)
  }
  useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('a, button, [tabindex="0"]')?.focus())
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      // An item's own menu (edit mode, checkpoint 110) is not "outside".
      if (!panel.current?.contains(t) && !anchor.current?.contains(t) && !(t as Element).closest?.('[data-testid="layout-item-menu"]')) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); anchor.current?.querySelector('button')?.focus() } }
    const shut = () => setOpen(false)
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc)
    window.addEventListener('resize', shut)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc); window.removeEventListener('resize', shut) }
  }, [open])
  return (
    <div ref={anchor} data-testid="sidebar-more" className={`absolute ${lying ? '' : 'inset-x-0'} flex items-center`} style={rowBox(lying, top, height)}>
      {/* Note 178a: "More ›", no count, so it never reads like a section's Show more. */}
      <NavToggle collapsed={collapsed} expanded={open} hiddenCount={ids.length} onClick={toggle} moreLabel={{ text: i18nT('nav.sidebar_more_button'), title: i18nT('nav.sidebar_more_title') }} dot={dot} />
      {open && box && (
        <OverlayPortal>
          {/* The click handler only closes the panel after a row's own link or
              button ran; Enter on those fires the same click, so keyboard use
              is covered. */}
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
          <div
            ref={panel}
            role="dialog"
            aria-label={i18nT('nav.sidebar_more_title')}
            data-testid="sidebar-more-panel"
            className="fixed z-[60] w-[240px] flex flex-col rounded-xl border border-border bg-bg-elevated shadow-lg overflow-hidden"
            style={box}
            // Opening a row closes the panel (after the row has handled the click).
            onClick={e => { if (!editing && (e.target as Element).closest('a, button')) setTimeout(() => setOpen(false)) }}
          >
            <div className="shrink-0 px-3 pt-3 pb-2 text-[13px] font-semibold text-text">{i18nT('nav.sidebar_more_title')}</div>
            <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 grid content-start gap-0.5">
              {ids.filter(id => !appIds.includes(id)).map(id => <div key={id} data-more-row={id}>{row(id)}</div>)}
              {/* Note 215: the sidebar's own "Apps" title, in its look. Built like the
                  sidebar's section titles (railGroups): the clip sits on the inner span, so
                  the scrolling grid can't shrink the row away (note 217), and the text
                  takes text-muted, not the dark .nav-section colour (note 218). */}
              {appIds.length > 0 && <div data-testid="sidebar-more-apps-title" className="nav-section flex items-center pl-3 pr-1 pt-3 pb-1"><span className="text-[13px] font-medium text-muted whitespace-nowrap overflow-hidden">{i18nT('app.apps')}</span></div>}
              {appIds.map(id => <div key={id} data-more-row={id}>{row(id)}</div>)}
            </div>
          </div>
        </OverlayPortal>
      )}
    </div>
  )
}
