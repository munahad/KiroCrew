/**
 * Edit layout, option 3: a separate editor on a drawing of the window
 * (design exploration). Built on Molly's sketch: a list of items on the left,
 * a small drawing of the window on the right with its areas as dashed drop
 * zones, Close, Cancel and Done. Built on further with the macOS Customize
 * Toolbar and Sketch toolbar editor patterns and the rest of this prototype:
 *  - Built in and Yours tabs (option 2's split), with search.
 *  - The list mirrors the drawing: grouped by area (Top bar, Sidebar, Bottom
 *    bar, Not shown) in the drawing's order, so a moved chip's row moves too.
 *    Each placed row has Move up / Move down and Hide; a Not shown row, Show.
 *    Hovering a row or a chip highlights both.
 *  - Chips in the drawing carry real icons. A chip's "⋯" menu (also on click)
 *    moves it, switches Icon only / Icon and label in a bar, and removes it.
 *    No grid: a drop line alone shows where an item will land. Dropping on
 *    the page does not hide (removing is a menu choice).
 *  - Changes apply on Done; Cancel puts back the layout as it was when the
 *    editor opened; leaving with changes asks "Keep your changes?".
 *
 * The real window sits behind an opaque backdrop, so editing the stored
 * layout in place shows nowhere but the drawing until Done; Cancel restores
 * the snapshot taken on open.
 *
 * Accessibility: a modal dialog (focus kept inside, Escape to leave); every
 * row and chip is a button; a selected chip moves with the arrow keys and
 * hides with Delete; every change is read out (WCAG 2.1.1, 2.5.7, 4.1.3).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowLeftToLine, ArrowRight, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, EyeOff, MoreHorizontal, Plus, Search, X, Lock } from 'lucide-react'

import { Btn } from '../../components/ui'
import { OverlayPortal } from '../../components/overlayRoot'
import { i18nT } from '../../i18n/t'
import { setItemStyle, useItemStyle } from '../../lib/barGrid'
import { groupForAdd, type AddGroup } from './addGroups'
import { BAR_GROUPS, barOrder, groupSpotIn, readBarGroups, splitOverflow, type BarGroup } from '../../lib/barGroups'
import { APPS_GROUP_ID, type RailGroup } from '../../lib/railLayout'
import {
  LOGO_ITEM, NOTIFY_ITEM, SEARCH_ITEM, SHELL_ITEM_MIME, announceLayout, canRemove, isWindowToggle, moveItem, placesOf, readChromeDrag, readPlace,
  readShellPlacement, setLayoutEditing, setSearchStyle, useChromeDrag, useLogoShown, useSearchStyle,
  type ShellZone,
  isWidgetItem,
} from '../../lib/shellLayout'
import { useChromeLook } from '../../lib/chromeLook'
import { setEditOptionGuard, usePreviewSide } from '../../lib/editOption'
import { APPS_FOLD_LIMIT, FoldLine, canFold } from '../nav/sectionFold'
import { appBlockedAt, columnIdsOf, columnOrder, isFootItem, isHeaderId } from '../../lib/sidebarGrid'
import { zoneLabel, startItemDrag } from './barItems'
import { offersStyle } from './barStyleChooser'
import { layoutItemLabel, restoreLayout, snapshotLayout } from './dragOnlyEdit'
import { FixedLock, FixedLockLabel } from './fixedLock'
import { safeGetItem } from '../../utils/safeStorage'
import { MOBILE_BREAKPOINT } from '../../hooks/useIsMobile'
import { announceMoved, announceStep, canStepInList, groupMoves, moveInto, spotOf, stepItem } from './keyboardMove'
import { GROUP_JUSTIFY, GroupDropLine, groupLabel } from './barGridView'
import { readBrand } from './brandStore'
import type { Candidate } from './layoutEditPanel'

type Place = ShellZone | 'none'

/** The list's order runs top to bottom; in a bar "earlier" is to the left. */
const earlierKey = (zone: ShellZone) => (zone === 'sidebar' ? 'ArrowUp' : 'ArrowLeft')
const laterKey = (zone: ShellZone) => (zone === 'sidebar' ? 'ArrowDown' : 'ArrowRight')
const ZONES: readonly ShellZone[] = ['top', 'sidebar', 'bottom']
type Tab = 'builtin' | 'yours'
type Category = Candidate['category']

export function PreviewEditor({ candidates, columnOf, categoryLabel, repeated, groups, where, place, reset, announcement }: {
  candidates: readonly Candidate[]
  columnOf: (x: Candidate) => Tab
  categoryLabel: (c: Category) => string
  repeated: ReadonlySet<string>
  groups: readonly RailGroup[]
  where: (id: string) => Place
  place: (id: string, to: Place, label: string) => void
  reset: () => void
  announcement: string
}) {
  // Note 17: the drawing takes the A frame's colours, like the real window.
  const chromeLook = useChromeLook()
  const [tab, setTab] = useState<Tab>('builtin')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  // The item under the pointer, in the list or the drawing: both light up.
  const [hot, setHot] = useState<string | null>(null)
  // A chip's "⋯" menu, placed under the chip.
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const dialogRef = useRef<HTMLDivElement>(null)
  const styleOf = useItemStyle()
  const searchStyle = useSearchStyle()
  // Note 29: Palette (the drawing is the only place to move items; beside it,
  // the items not shown) or List (every item, as before).
  const side = usePreviewSide()

  // The layout as it was on open: Cancel and Discard put it back. The logo
  // and the bell keep their own stores, outside the shared snapshot.
  const initial = useRef(snapshotLayout())
  // The logo's raw key is in the snapshot, so a revert puts back "no choice
  // yet" too, and the look's default applies again (note 33).
  const initialOwn = useRef({ bell: readPlace(NOTIFY_ITEM) })
  const own = () => ({ bell: readPlace(NOTIFY_ITEM) })
  const dirty = () => JSON.stringify([snapshotLayout(), own()]) !== JSON.stringify([initial.current, initialOwn.current])
  const revert = () => {
    restoreLayout(initial.current)
    const { bell } = initialOwn.current
    moveItem(NOTIFY_ITEM, bell === 'none' ? null : bell)
  }
  // A band switch waiting on "Keep your changes?"; null when leaving edit mode.
  const pendingSwitch = useRef<(() => void) | null>(null)
  // True once the person chose keep or discard, so unmounting reverts nothing.
  const settled = useRef(false)
  const finish = (keep: boolean) => {
    if (!keep) revert()
    settled.current = true
    const next = pendingSwitch.current
    pendingSwitch.current = null
    setConfirming(false)
    if (next) next(); else setLayoutEditing(false)
  }
  const done = () => finish(true)
  const cancel = () => finish(false)
  const stay = () => { pendingSwitch.current = null; setConfirming(false) }
  const leave = () => { if (dirty()) setConfirming(true); else done() }
  // Switching option in the prototype band asks first when there are changes
  // (Keep: they stay and the band switches; Discard: put back, then switch).
  // Any other way out that skips the prompt (the window narrowed to phone
  // size) puts the layout back, as Cancel does: changes never stay unasked.
  useEffect(() => {
    setEditOptionGuard(proceed => {
      if (!dirty()) { settled.current = true; return false }
      pendingSwitch.current = proceed
      setConfirming(true)
      return true
    })
    return () => {
      setEditOptionGuard(null)
      if (!settled.current && dirty()) revert()
      // Note 155: the window going phone-narrow is a Cancel, so the dialog
      // does not come back by itself, with a fresh draft, on widen (note 72).
      if (!settled.current && window.matchMedia?.(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`).matches) setLayoutEditing(false)
    }
    // Reads refs and the stores only, so the first render's closures hold.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const logoShown = useLogoShown()

  // Widget places change through their own event; redraw on it.
  const [, setTick] = useState(0)
  useEffect(() => {
    const bump = () => setTick(t => t + 1)
    window.addEventListener('mc:two-place-changed', bump)
    window.addEventListener('mc:search-style-changed', bump)
    window.addEventListener('mc:bar-groups-changed', bump)
    return () => {
      window.removeEventListener('mc:bar-groups-changed', bump)
      window.removeEventListener('mc:two-place-changed', bump)
      window.removeEventListener('mc:search-style-changed', bump)
    }
  }, [])

  const byId = useMemo(() => new Map(candidates.map(x => [x.id, x])), [candidates])
  const labelOf = (id: string) => byId.get(id)?.meta.label ?? layoutItemLabel(id)

  // What each area holds, in the order it draws it. The logo is not in any
  // order: it is drawn at the sidebar's head, beside the fixed items.
  const inZone = (zone: ShellZone): string[] => {
    if (zone === 'top' || zone === 'bottom') return barOrder(zone).filter(id => byId.has(id) && where(id) === zone)
    const rows = columnOrder(columnIdsOf(groups)).filter(id => !isHeaderId(id) && id !== LOGO_ITEM && byId.has(id) && where(id) === 'sidebar')
    // Tool rows (the terminal) sit above the foot rows ("You"), as the column draws them.
    const side = readShellPlacement().side.filter(id => id !== LOGO_ITEM && byId.has(id) && !rows.includes(id))
    return [...rows.filter(id => !isFootItem(id)), ...side, ...rows.filter(isFootItem)]
  }
  const logoPlaced = logoShown && byId.has(LOGO_ITEM)

  /* ── Moves ── */

  /** Drop `id` on `zone`: in a bar at `index` of `group` (note 2), in the
   *  sidebar before the item at `index` of the drawing's order, which still
   *  holds `id` itself while it is dragged (the drop line counts the same). */
  const dropAt = (id: string, zone: ShellZone, index: number, group?: BarGroup) => {
    // Refuse what the item may not do (the logo in a bar).
    if (!placesOf(id).includes(zone)) return
    // The logo at the sidebar's head is not a row: it goes back to the head.
    if (id === LOGO_ITEM && zone === 'sidebar') { place(id, zone, labelOf(id)); return }
    if (zone === 'top' || zone === 'bottom') moveInto(id, zone, group ? { group, index } : 'end')
    else if (isWindowToggle(id)) dropToggleInSidebar(id, index)
    else {
      // The index counts `id` when it sits above the spot: convert it to an
      // index among the other items, as blockedAt does (review item 1).
      const order = inZone(zone)
      const others = order.filter(x => x !== id)
      const before = others[order.slice(0, index).filter(x => x !== id).length]
      moveInto(id, 'sidebar', before ? (spotOf(before)?.pos ?? 'end') : 'end')
    }
    announceMoved(labelOf(id), zone, id)
    setSelected(id)
  }
  /** The sidebar draws window toggles (Terminal) in their own rows just
   *  above "You", so one lands at the dropped spot among those rows. */
  const toggleRange = (id: string | null) => {
    const order = inZone('sidebar').filter(x => x !== id)
    const tools = readShellPlacement().side.filter(x => x !== id)
    const first = tools.length ? order.indexOf(tools[0]) : order.findIndex(isFootItem)
    const start = first < 0 ? order.length : first
    return { start, end: start + tools.length, tools }
  }
  /** `index` is in the drawing's order (with `id`), as the drop line. */
  const dropToggleInSidebar = (id: string, index: number) => {
    const { start, end } = toggleRange(id)
    const k = inZone('sidebar').slice(0, index).filter(x => x !== id).length
    const at = Math.max(start, Math.min(end, k)) - start
    moveItem(id, 'sidebar')
    // Then step it to its spot among the tool rows (moveWithinBar underneath).
    let i = readShellPlacement().side.indexOf(id)
    while (i > at && stepItem(id, 'sidebar', 'ArrowUp', true, groups)) i--
    while (i < at && stepItem(id, 'sidebar', 'ArrowDown', true, groups)) i++
  }
  const hide = (id: string) => {
    if (!canRemove(id)) return
    place(id, 'none', labelOf(id))
    if (selected === id) setSelected(null)
    if (menu?.id === id) setMenu(null)
  }
  const toggle = (id: string) => (where(id) === 'none' ? place(id, 'sidebar', labelOf(id)) : hide(id))
  const canStep = (id: string, earlier: boolean) => {
    const z = where(id)
    if (z === 'none' || (id === LOGO_ITEM && z === 'sidebar')) return false
    // The same list step as the move itself (checkpoint 57), so an arrow
    // is on exactly when a press shows a move.
    return canStepInList(id, z, earlier ? -1 : 1, groups)
  }
  /** Keep keyboard focus on an item after its menu closes, wherever it is
   *  drawn now: its chip in the drawing, else its palette item or list row,
   *  else the dialog. Without this focus drops out of the dialog (Escape and
   *  the Tab trap stop working). */
  const focusItem = (id: string) => requestAnimationFrame(() => {
    const d = dialogRef.current
    const sel = CSS.escape(id)
    ;(d?.querySelector<HTMLElement>(`[data-preview-chip="${sel}"]`) ?? d?.querySelector<HTMLElement>(`[data-preview-palette-item="${sel}"]`)
      ?? d?.querySelector<HTMLElement>(`[data-preview-row="${sel}"] button`) ?? d)?.focus()
  })
  const openMenu = (id: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setSelected(id)
    setMenu({ id, x: r.left, y: r.bottom + 4 })
  }
  const step = (id: string, key: string) => {
    const from = where(id)
    if (from === 'none' || (id === LOGO_ITEM && from === 'sidebar')) return
    // Its bars are lists: a step goes past the next item (checkpoint 57).
    const to = stepItem(id, from, key, true, groups)
    if (to) {
      announceStep(labelOf(id), from, to, key)
      requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>(`[data-preview-chip="${CSS.escape(id)}"]`)?.focus())
    }
  }
  const setIconOnly = (id: string, icon: boolean) => {
    if (id === SEARCH_ITEM) {
      setSearchStyle(icon ? 'icon' : 'field')
      announceLayout(i18nT(icon ? 'nav.layout_search_now_icon' : 'nav.layout_search_now_field'))
    } else {
      setItemStyle(id, icon ? 'icon' : 'label')
      announceLayout(i18nT(icon ? 'nav.layout_now_icon' : 'nav.layout_now_label', { item: labelOf(id) }))
    }
  }
  const iconOnly = (id: string) => (id === SEARCH_ITEM ? searchStyle === 'icon' : styleOf(id) === 'icon')

  /* ── Dialog keyboard: Escape leaves (asking first), Tab stays inside ── */

  // The list's search; Palette has none, so the dialog itself (focus must start inside it).
  useEffect(() => { (dialogRef.current?.querySelector<HTMLElement>('[data-autofocus]') ?? dialogRef.current)?.focus() }, [])
  const onDialogKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (confirming) stay()
      else if (menu) { const id = menu.id; setMenu(null); focusItem(id) }
      else if (moreOpen) closeMore(true)
      else if (selected) setSelected(null)
      else leave()
      return
    }
    if (e.key !== 'Tab') return
    const f = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input, [tabindex="0"]') ?? [])]
      .filter(el => el.offsetParent !== null)
    if (f.length === 0) return
    const first = f[0], last = f[f.length - 1]
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  /* ── The list ── */

  const q = query.trim().toLowerCase()
  const rows = candidates.filter(x => columnOf(x) === tab && (!q || x.meta.label.toLowerCase().includes(q)))
  const counts = { builtin: candidates.filter(x => columnOf(x) === 'builtin').length, yours: candidates.filter(x => columnOf(x) === 'yours').length }
  const placeName = (p: Place) => (p === 'none' ? i18nT('nav.layout_zone_none') : zoneLabel(p))

  /* ── The drawing: drop targets ── */

  const [over, setOver] = useState<{ zone: ShellZone; index: number; group?: BarGroup } | null>(null)
  const drag = useChromeDrag()
  // Note 24: the drawing's bars are narrower than the real ones, so they make
  // their own More from measured widths (as barGridView does), and a full
  // group never runs into the next one.
  const drawBars = useRef<Record<'top' | 'bottom', HTMLDivElement | null>>({ top: null, bottom: null })
  const chipW = useRef<Record<string, number>>({})
  const [drawW, setDrawW] = useState({ top: 0, bottom: 0 })
  const [, setChipTick] = useState(0)
  const chipWidth = (id: string) => chipW.current[id] ?? (iconOnly(id) ? 26 : 96)
  // Runs after every render, like barGridView's measuring: it sets state only
  // when a width moved by more than 1px, so it settles and cannot loop.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const next = { top: drawBars.current.top?.getBoundingClientRect().width ?? 0, bottom: drawBars.current.bottom?.getBoundingClientRect().width ?? 0 }
    if (Math.abs(next.top - drawW.top) > 1 || Math.abs(next.bottom - drawW.bottom) > 1) setDrawW(next)
    let changed = false
    for (const bar of [drawBars.current.top, drawBars.current.bottom]) {
      for (const el of bar?.querySelectorAll<HTMLElement>('[data-preview-chip]') ?? []) {
        const id = el.dataset.previewChip!
        const w = (el.parentElement ?? el).getBoundingClientRect().width
        if (w > 0 && Math.abs((chipW.current[id] ?? 0) - w) > 1) { chipW.current[id] = w; changed = true }
      }
    }
    if (changed) setChipTick(t => t + 1)
  })
  const [moreOpen, setMoreOpen] = useState<'top' | 'bottom' | null>(null)
  useEffect(() => { if (drag.id === null) return; const t = window.setTimeout(() => setMoreOpen(null), 0); return () => window.clearTimeout(t) }, [drag.id])
  const moreButton = (zone: string) => dialogRef.current?.querySelector<HTMLElement>(`[data-testid="preview-more-${zone}"]`) ?? null
  const closeMore = (focusButton: boolean) => {
    const b = moreOpen && focusButton ? moreButton(moreOpen) : null
    setMoreOpen(null)
    b?.focus()
  }
  // The open list follows its button when the drawing scrolls, closes on a
  // press outside it, and takes focus on its first chip (review item 6).
  const [, setMoreTick] = useState(0)
  useEffect(() => {
    if (!moreOpen) return
    const bump = () => setMoreTick(t => t + 1)
    const away = (e: PointerEvent) => {
      const t = e.target as Element | null
      if (t?.closest('[data-preview-more-list]') || t?.closest('[data-testid^="preview-more-"]') || t?.closest('[data-testid="preview-chip-menu"]')) return
      setMoreOpen(null)
    }
    window.addEventListener('scroll', bump, true)
    window.addEventListener('resize', bump)
    window.addEventListener('pointerdown', away, true)
    requestAnimationFrame(() => dialogRef.current?.querySelector<HTMLElement>('[data-preview-more-list] [data-preview-chip]')?.focus())
    return () => {
      window.removeEventListener('scroll', bump, true)
      window.removeEventListener('resize', bump)
      window.removeEventListener('pointerdown', away, true)
    }
  }, [moreOpen])
  /** A bar's drop spot: the group under the pointer and the index in it. */
  const barSpot = (e: DragEvent, id: string | null) => groupSpotIn(e.currentTarget as HTMLElement, e.clientX, id, 'data-preview-chip')
  const indexAt = (e: DragEvent, zone: ShellZone) => {
    // The sidebar's head (logo, Crews, collapse) is fixed: drops land below it.
    const chips = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-preview-chip]')].filter(c => !c.closest('[data-preview-head]'))
    const vertical = zone === 'sidebar'
    const i = chips.findIndex(c => {
      const r = c.getBoundingClientRect()
      return vertical ? e.clientY < r.top + r.height / 2 : e.clientX < r.left + r.width / 2
    })
    const index = i < 0 ? chips.length : i
    // A window toggle lands among the tool rows (see dropToggleInSidebar),
    // so its line shows there too: where it shows is where it lands.
    const id = readChromeDrag().id
    if (vertical && id && isWindowToggle(id)) {
      // Clamp among the other items, then back to the drawing's order (with
      // `id`), which the drop line and dropToggleInSidebar both use.
      const order = inZone('sidebar')
      const { start, end } = toggleRange(id)
      const k = Math.max(start, Math.min(end, order.slice(0, index).filter(x => x !== id).length))
      let f = 0
      for (let c = 0; f < order.length; f++) {
        if (c === k) break
        if (order[f] !== id) c++
      }
      return f
    }
    return index
  }
  /** Note 28: an app dragged below the sidebar's Terminal and "You". */
  const blockedAt = (zone: ShellZone, index: number, id: string | null) => {
    if (zone !== 'sidebar' || !id) return false
    const order = inZone('sidebar')
    const before = order.slice(0, index).filter(x => x !== id).length
    return appBlockedAt(id, order.filter(x => x !== id), before)
  }
  const zoneDrop = (zone: ShellZone) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(SHELL_ITEM_MIME)) return
      e.stopPropagation()
      // A spot the item may not take: no landing line, and no preventDefault,
      // so the browser shows its not-allowed pointer (⊘).
      if (blockedAt(zone, indexAt(e, zone), readChromeDrag().id)) { if (over) setOver(null); return }
      // A bar the item may not go to (the logo in the bottom bar): the same
      // ⊘ and no lit group as the real bars (review item 3).
      const refused = readChromeDrag().id
      if (refused && !placesOf(refused).includes(zone)) { if (over) setOver(null); return }
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      if (zone !== 'sidebar') {
        const dragId = readChromeDrag().id
        const spot = barSpot(e, dragId)
        if (spot && (over?.zone !== zone || over.index !== spot.index || over.group !== spot.group)) setOver({ zone, ...spot })
        return
      }
      const index = indexAt(e, zone)
      if (over?.zone !== zone || over.index !== index) setOver({ zone, index })
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const id = e.dataTransfer.getData(SHELL_ITEM_MIME)
      setOver(null)
      if (!id) return
      if (zone !== 'sidebar') {
        const spot = barSpot(e, id)
        dropAt(id, zone, spot?.index ?? 0, spot?.group)
        return
      }
      const index = indexAt(e, zone)
      if (!blockedAt(zone, index, id)) dropAt(id, zone, index)
    },
  })
  useEffect(() => {
    const clear = () => setOver(null)
    window.addEventListener('dragend', clear)
    return () => window.removeEventListener('dragend', clear)
  }, [])

  const chip = (id: string, zone: ShellZone, named = false) => {
    const x = byId.get(id)
    if (!x) return null
    // Note 83: a More list names every chip, as the real More list does.
    const compact = !named && zone !== 'sidebar' && iconOnly(id)
    // Note 131: the logo chip shows the logo, with the KIRO CREW wordmark
    // only when it shows its label (Icon and label), as the real bar does.
    const word = id === LOGO_ITEM ? (readBrand().botName || 'Kiro Crew') : null
    const on = selected === id || menu?.id === id
    const lit = hot === id
    return (
      <span
        key={id}
        className={`group/chip relative flex min-w-0 shrink-0 ${zone === 'sidebar' || named ? 'w-full' : 'max-w-[132px]'}`}
        onPointerEnter={() => setHot(id)}
        onPointerLeave={() => setHot(h => (h === id ? null : h))}
      >
        <button
          type="button"
          data-preview-chip={id}
          // The logo drags between the sidebar's head and the top bar (checkpoint 56).
          draggable
          onDragStart={e => { setMenu(null); startItemDrag(e, id) }}
          onClick={e => (menu?.id === id ? setMenu(null) : openMenu(id, e.currentTarget))}
          onKeyDown={e => {
            if (e.key.startsWith('Arrow')) { e.preventDefault(); step(id, e.key) }
            else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); hide(id) }
          }}
          aria-haspopup="menu"
          aria-expanded={menu?.id === id}
          aria-label={x.meta.label}
          aria-describedby="preview-chip-hint"
          title={x.meta.label}
          className={`flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-md border px-1.5 pr-5 text-[11px] cursor-grab active:cursor-grabbing ${
            // Note 23: the same neutral greys as option 1, never the accent.
            on ? 'border-text/60 bg-text/10 text-text-strong' : lit ? 'border-text/40 bg-bg-hover text-text' : 'border-border bg-bg text-text hover:bg-bg-hover'}`}
        >
          <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center [&_svg]:h-3.5 [&_svg]:w-3.5">{x.meta.icon}</span>
          {/* Note 148: the wordmark coloured as the real one (grey KIRO, purple CREW). */}
          {!compact && <span className={`min-w-0 truncate ${word ? 'font-bold uppercase tracking-[.06em]' : ''}`}>{word && word.includes(' ')
            ? <><span className="text-muted">{word.slice(0, word.lastIndexOf(' ') + 1)}</span><span className="text-accent/90">{word.slice(word.lastIndexOf(' ') + 1)}</span></>
            : word ?? x.meta.label}</span>}
        </button>
        {/* The "⋯" More button: the same menu as a click on the chip. Left out
            of the Tab order and the accessibility tree (the chip opens it). */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          draggable={false}
          title={i18nT('nav.layout_item_more')}
          data-testid="preview-chip-more"
          onClick={e => { e.stopPropagation(); if (menu?.id === id) setMenu(null); else openMenu(id, e.currentTarget.previousElementSibling as HTMLElement) }}
          className={`absolute right-0.5 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded border-none bg-transparent text-muted hover:text-text cursor-pointer ${
            on || lit ? 'opacity-100' : 'opacity-0 group-hover/chip:opacity-100 group-focus-within/chip:opacity-100'}`}
        >
          <MoreHorizontal size={12} aria-hidden="true" />
        </button>
      </span>
    )
  }
  const line = (vertical: boolean) => (
    <span aria-hidden="true" data-testid="preview-drop-line" className={`shrink-0 rounded-full bg-text/70 ${vertical ? 'h-0.5 w-full' : 'h-5 w-0.5'}`} />
  )
  /** An item no editor moves (the Crews switcher, the collapse button): drawn
   *  in place, with no drag and no menu. */
  const fixedRef = useRef<HTMLSpanElement>(null)
  const fixed = (label: string, icon: ReactNode, testId: string, iconOnlyChip = false) => (
    // Focusable so keyboard users reach its lock and hear it is fixed
    // (checkpoint 57): on hover or focus, a faded lock where a chip's handle
    // would sit, and "Fixed in sidebar, can't be moved". No drag, no menu.
    <span
      ref={fixedRef}
      data-preview-fixed={testId}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      role="img"
      aria-label={i18nT('nav.layout_fixed_collapse')}
      className="group/fixed relative flex shrink-0 items-center gap-0.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <FixedLock labelSide="none" />
      {/* Note 27: the label to the right, where the drawing's edge never clips it. */}
      <FixedLockLabel anchor={fixedRef} />
      <span className={`flex h-6 min-w-0 shrink-0 items-center gap-1.5 rounded-md border border-dotted border-border px-1.5 text-[11px] text-muted ${iconOnlyChip ? 'w-6 justify-center px-0' : ''}`}>
        <span aria-hidden="true" className="flex h-3.5 w-3.5 shrink-0 items-center justify-center [&_svg]:h-3.5 [&_svg]:w-3.5">{icon}</span>
        <span aria-hidden="true" className={iconOnlyChip ? 'sr-only' : 'min-w-0 truncate'}>{label}</span>
      </span>
    </span>
  )
  /** The sidebar's head, as the window draws it: the logo (optional) and the
   *  separate collapse button on one row. The window's rule (checkpoint 57):
   *  a collapsed sidebar with the logo shows the logo only (it opens the
   *  sidebar); without it, the expand button. Expanded, the button always. */
  const navCollapsed = safeGetItem('mc-nav') !== '0'
  const sidebarHead = () => (
    <div data-preview-head="" className="flex shrink-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-1">
        <div className="flex min-w-0 flex-1">{logoPlaced && chip(LOGO_ITEM, 'sidebar')}</div>
        {!(navCollapsed && logoPlaced) && fixed(i18nT('nav.layout_locked_toggle'), <ArrowLeftToLine />, 'collapse', true)}
      </div>
    </div>
  )
  const zoneBody = (zone: ShellZone) => {
    const ids = inZone(zone)
    const vertical = zone === 'sidebar'
    const at = over?.zone === zone ? over.index : -1
    // Remove all only where it saves clicks: a bar with two or more items it can remove.
    const removable = ids.filter(canRemove)
    const frame = `relative flex min-w-0 gap-1 rounded-lg border-2 border-dashed ${vertical ? 'p-1.5' : 'px-1.5 py-1'} transition-colors ${
      over?.zone === zone ? 'border-text/60 bg-text/5' : 'border-text/30'}`
    if (vertical) {
      const out: ReactNode[] = []
      // Checkpoint 80 (note 179): a grey line where the Apps fold falls, after
      // the section's 6th app; the window shows the apps below it behind
      // "Show N more". Not a chip, so drops and keyboard moves skip it.
      const apps = ids.filter(id => (groups.find(g => g.id === APPS_GROUP_ID)?.items ?? []).includes(id) && !isFootItem(id) && !isWidgetItem(id))
      const foldAfter = canFold(apps.length, APPS_FOLD_LIMIT) ? apps[APPS_FOLD_LIMIT - 1] : null
      ids.forEach((id, i) => {
        if (i === at) out.push(<span key={`line-${i}`} className="contents">{line(true)}</span>)
        out.push(chip(id, zone))
        if (id === foldAfter) out.push(<FoldLine key="fold-line" compact={false} className="h-3 shrink-0" />)
      })
      if (at >= ids.length) out.push(<span key="line-end" className="contents">{line(true)}</span>)
      return (
        <div role="group" aria-label={zoneLabel(zone)} data-preview-zone={zone} {...zoneDrop(zone)} className={`${frame} min-h-full flex-col`}>
          {sidebarHead()}
          {out}
          {ids.length === 0 && at < 0 && <span className="pointer-events-none m-auto text-[11px] text-muted">{i18nT('nav.layout_preview_empty_area')}</span>}
        </div>
      )
    }
    // A bar: the real bars' three groups and alignment (notes 3 and 5).
    const g = readBarGroups(zone)
    // Note 143: the drawing overflows from its own room only. It used to add
    // the real bar's More too, which drew ⋯ while Left still had room.
    const inGroup = (name: BarGroup) => g[name].filter(id => ids.includes(id))
    const own = splitOverflow({ left: inGroup('left'), center: inGroup('center'), right: inGroup('right') }, chipWidth, drawW[zone], { left: 4, center: 4, right: 4 }, 8, null, { gap: 4, more: 28 })
    const hiddenOf = (name: BarGroup) => own[name].more
    const anyHidden = BAR_GROUPS.some(x => hiddenOf(x).length > 0)
    // Note 130: Left, Center and Right are equal thirds; a group that runs
    // out of room borrows its neighbours' unused room first (note 122).
    // Equal thirds keep Center at the true middle of the bar (note 121).
    const room = Math.max(0, drawW[zone] - 16)
    const needOf = (name: BarGroup) => g[name].filter(id => ids.includes(id) && !hiddenOf(name).includes(id)).reduce((s, id) => s + chipWidth(id) + 4, 0) + 6 + (name === 'right' && anyHidden ? 28 : 0)
    // Note 143: a group gets at least what its chips need; the room left is
    // shared equally by the groups that need less (so a group that needs
    // more than an equal share of the rest keeps its chips in its own box).
    const third = room / 3
    let tracks = 'repeat(3, minmax(0, 1fr))'
    if (room > 0 && BAR_GROUPS.some(x => needOf(x) > third)) {
      const fixed = new Set<BarGroup>()
      let share = third
      for (;;) {
        const free = BAR_GROUPS.filter(x => !fixed.has(x))
        share = free.length ? (room - [...fixed].reduce((s, x) => s + needOf(x), 0)) / free.length : 0
        const grow = free.filter(x => needOf(x) > share)
        if (grow.length === 0 || grow.length === free.length) { grow.forEach(x => fixed.add(x)); break }
        grow.forEach(x => fixed.add(x))
      }
      tracks = BAR_GROUPS.map(x => (fixed.has(x) ? `${Math.ceil(needOf(x))}px` : `minmax(0, ${Math.max(0, Math.floor(share))}px)`)).join(' ')
    }
    const group = (name: BarGroup) => {
      const hidden = hiddenOf(name)
      const list = g[name].filter(id => ids.includes(id) && !hidden.includes(id))
      const lit = over?.zone === zone && over.group === name
      const others = list.filter(id => id !== drag.id)
      const before = name === 'right' ? hidden : []
      const lineAt = lit ? Math.max(0, Math.min(over!.index - before.filter(id => id !== drag.id).length, others.length)) : -1
      const out: ReactNode[] = []
      // Note 133: one More per bar, at its right end.
      const moreChip = name === 'right' && anyHidden ? (
        <button
          key="more"
          type="button"
          data-testid={`preview-more-${zone}`}
          aria-label={i18nT('nav.layout_bar_more_menu', { place: zoneLabel(zone) })}
          title={i18nT('nav.layout_bar_more_menu', { place: zoneLabel(zone) })}
          aria-expanded={moreOpen === zone}
          onClick={() => setMoreOpen(o => (o === zone ? null : zone))}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-bg text-muted hover:bg-bg-hover hover:text-text cursor-pointer"
        >
          <MoreHorizontal size={12} aria-hidden="true" />
        </button>
      ) : null
      let n = 0
      for (const id of list) {
        if (id !== drag.id && n === lineAt) out.push(<GroupDropLine key="line" />)
        out.push(chip(id, zone))
        if (id !== drag.id) n++
      }
      if (lineAt >= others.length) out.push(<GroupDropLine key="line" />)
      if (moreChip) out.push(moreChip)
      return (
        <div
          key={name}
          data-bar-group={name}
          role="group"
          aria-label={groupLabel(name)}
          data-bar-hidden-before={before.join(',')}
          data-testid={`preview-group-${zone}-${name}`}
          className={`relative flex h-full min-w-0 items-center gap-1 rounded-md px-0.5 transition-colors ${GROUP_JUSTIFY[name]} [overflow-x:clip] ${
            lit ? 'bg-text/10 outline outline-1 outline-text/45 -outline-offset-1' : 'outline-dashed outline-1 outline-text/20 -outline-offset-1'}`}
        >
          {out}
          {/* Note 130: an empty group says so inside its own box. */}
          {list.length === 0 && !moreChip && lineAt < 0 && (
            <span className="pointer-events-none flex-1 truncate text-center text-[10px] text-muted">{i18nT('nav.layout_preview_drop_here')}</span>
          )}
          {/* Note 110: the Left/Center/Right names are read by screen readers
              (role="group" aria-label above), not drawn as words on the bar. */}
        </div>
      )
    }
    return (
      <div role="group" aria-label={zoneLabel(zone)} data-preview-zone={zone} {...zoneDrop(zone)} className={`${frame} h-full items-center`}>
        {/* Note 128: the groups fill the frame's inner height, centred, with an equal gap above and below. */}
        <div ref={el => { drawBars.current[zone] = el }} data-preview-bar={zone} className="grid h-full min-w-0 flex-1 items-center gap-2" style={{ gridTemplateColumns: tracks }}>
          {BAR_GROUPS.map(group)}
        </div>
        {moreOpen === zone && (
          <div
            role="group"
            aria-label={i18nT('nav.layout_bar_more_menu', { place: zoneLabel(zone) })}
            data-testid={`preview-more-list-${zone}`}
            className="fixed z-[87] flex w-max min-w-[160px] max-w-[260px] flex-col gap-1 rounded-lg border border-border bg-bg-elevated p-1.5 shadow-xl"
            data-preview-more-list=""
            // Note 149: under the ⋯ button, right edges lined up, so the list
            // stays inside the dialog; the bottom bar's list opens above it.
            style={(() => {
              const r = moreButton(moreOpen)?.getBoundingClientRect()
              const d = dialogRef.current?.getBoundingClientRect()
              const right = Math.max(window.innerWidth - (r?.right ?? 0), d ? window.innerWidth - d.right + 8 : 8)
              return zone === 'bottom' ? { right, bottom: window.innerHeight - (r?.top ?? 0) + 4 } : { right, top: (r?.bottom ?? 0) + 4 }
            })()}
          >
            {BAR_GROUPS.filter(x => hiddenOf(x).length > 0).map(x => (
              // Small Left / Center / Right headings (note 133).
              <div key={x} role="group" aria-label={groupLabel(x)} className="flex flex-col gap-1">
                <span aria-hidden="true" className="px-1 pt-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">{groupLabel(x)}</span>
                {hiddenOf(x).map(id => chip(id, zone, true))}
              </div>
            ))}
          </div>
        )}
        {/* Note 111: Remove all only when this bar holds more than 3 items.
            Note 121: it sits on the frame's edge, like a fieldset legend, so
            it takes no width from the bar and Center stays at the true middle. */}
        {removable.length >= 2 && ids.length > 3 && (
          <button
            type="button"
            onClick={() => { for (const id of removable) place(id, 'none', labelOf(id)) }}
            className={`absolute right-3 ${zone === 'top' ? 'top-0' : 'bottom-0'} z-10 ${zone === 'top' ? '-translate-y-1/2' : 'translate-y-1/2'} rounded border-none bg-bg px-1 text-[10px] leading-[14px] text-muted hover:text-text hover:underline cursor-pointer`}
          >
            {i18nT('nav.layout_preview_clear_area')}
          </button>
        )}
      </div>
    )
  }

  /* ── The palette (note 29): the items not shown ── */

  const [paletteOver, setPaletteOver] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')
  useEffect(() => {
    const clear = () => setPaletteOver(false)
    window.addEventListener('dragend', clear)
    return () => window.removeEventListener('dragend', clear)
  }, [])
  /** A chip dragged back onto the palette is removed (only what may be removed). */
  const paletteTakes = (id: string | null) => !!id && where(id) !== 'none' && canRemove(id)
  const palette = () => {
    const notShown = candidates.filter(x => where(x.id) === 'none')
    // Note 37: the same groups as option 1's "+" lists: Tools, Pages, Apps,
    // Bots, and Recent sessions (the 5 most recent; the search finds the rest).
    const sections = groupForAdd(notShown.map(x => ({ ...x, label: x.meta.label, group: (x.category === 'mates' ? 'bots' : x.category) as AddGroup })), paletteQuery)
    return (
      // A chip dropped here is removed: a pointer convenience, its ⋯ Remove is the keyboard path.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
      <section
        className={`flex h-[260px] w-full shrink-0 flex-col rounded-lg border-2 border-dashed p-2 transition-colors @[820px]:h-auto @[820px]:min-h-0 @[820px]:w-[300px] @[820px]:min-w-[180px] @[820px]:shrink-[100] ${paletteOver ? 'border-text/45 bg-text/10' : 'border-transparent'}`}
        aria-labelledby="preview-palette-title"
        data-testid="preview-palette"
        onDragOver={e => {
          if (!e.dataTransfer.types.includes(SHELL_ITEM_MIME) || !paletteTakes(readChromeDrag().id)) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          if (!paletteOver) setPaletteOver(true)
        }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaletteOver(false) }}
        onDrop={e => {
          e.preventDefault()
          setPaletteOver(false)
          const id = e.dataTransfer.getData(SHELL_ITEM_MIME)
          if (paletteTakes(id)) hide(id)
        }}
      >
        <h3 id="preview-palette-title" className="m-0 px-1 text-[13px] font-semibold text-text">
          {i18nT('nav.layout_zone_none')} <span className="font-normal text-muted">{notShown.length}</span>
        </h3>
        <p className="m-0 mt-0.5 mb-2 px-1 text-[12px] text-muted">{paletteOver ? i18nT('nav.layout_preview_palette_drop') : i18nT('nav.layout_preview_palette_hint')}</p>
        <label className="mb-2 flex items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-1.5 focus-within:border-text/50">
          <Search size={14} aria-hidden="true" className="shrink-0 text-muted" />
          <input
            value={paletteQuery}
            onChange={e => setPaletteQuery(e.target.value)}
            // Note 161b: shorter, so it is not cut at 1024 px.
            placeholder={i18nT('nav.layout_preview_search_items')}
            aria-label={i18nT('nav.layout_preview_search_items')}
            data-testid="preview-palette-search"
            className="min-w-0 flex-1 border-none bg-transparent text-[13px] text-text outline-none placeholder:text-muted"
          />
        </label>
        <div className="min-h-0 flex-1 overflow-y-auto" data-testid="preview-palette-items">
          {sections.length === 0 && <p className="m-0 px-2 py-6 text-center text-[13px] text-muted">{paletteQuery.trim() ? i18nT('nav.rail_palette_no_results', { query: paletteQuery.trim() }) : i18nT('nav.layout_preview_palette_empty')}</p>}
          {sections.map(sec => (
            <div key={sec.group} role="group" aria-labelledby={`preview-palette-${sec.group}`} className="mb-2" data-testid={`preview-palette-group-${sec.group}`}>
              <h4 id={`preview-palette-${sec.group}`} className="m-0 px-1 pb-1 text-[11px] font-medium uppercase tracking-wide text-muted">{sec.title}</h4>
              <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
                {sec.items.map(x => (
                  <li key={x.id} className="group/chip relative flex min-w-0 max-w-full">
                    <button
                      type="button"
                      data-preview-palette-item={x.id}
                      draggable
                      onDragStart={e => { setMenu(null); startItemDrag(e, x.id) }}
                      // Enter or a click: the menu of places to add it to.
                      onClick={e => (menu?.id === x.id ? setMenu(null) : openMenu(x.id, e.currentTarget))}
                      aria-haspopup="menu"
                      aria-expanded={menu?.id === x.id}
                      title={x.detail && repeated.has(x.meta.label) ? `${x.meta.label} · ${x.detail}` : x.meta.label}
                      className={`flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-md border px-2 pr-6 text-[12px] cursor-grab active:cursor-grabbing ${
                        menu?.id === x.id ? 'border-text/60 bg-text/10 text-text-strong' : 'border-border bg-bg text-text hover:bg-bg-hover'}`}
                    >
                      <span aria-hidden="true" className="flex h-3.5 w-3.5 shrink-0 items-center justify-center [&_svg]:h-3.5 [&_svg]:w-3.5">{x.meta.icon}</span>
                      <span className="min-w-0 truncate">{x.meta.label}</span>
                    </button>
                    {/* "⋯": the same menu (the chip itself opens it by keyboard). */}
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-hidden="true"
                      draggable={false}
                      title={i18nT('nav.layout_item_more')}
                      data-testid="preview-palette-more"
                      onClick={e => { e.stopPropagation(); if (menu?.id === x.id) setMenu(null); else openMenu(x.id, e.currentTarget.previousElementSibling as HTMLElement) }}
                      className="absolute right-1 top-1/2 flex h-4 w-4 -translate-y-1/2 items-center justify-center rounded border-none bg-transparent text-muted hover:text-text cursor-pointer opacity-60 group-hover/chip:opacity-100"
                    >
                      <MoreHorizontal size={12} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    )
  }

  // The drawing keeps the window's own proportions.
  const ratio = typeof window !== 'undefined' ? Math.min(1.9, Math.max(1.2, window.innerWidth / window.innerHeight)) : 1.6
  // Note 150: side by side with the list, the drawing is no wider than its
  // box's height allows, so the whole drawing (bottom bar included) shows
  // without scrolling; stacked (below 820px of dialog) it keeps its width.
  // Note 151: the sidebar column keeps 172px for its rows, plus the width of
  // its scrollbar when the rows overflow, so the logo is never cut.
  const drawingRef = useRef<HTMLElement>(null)
  const sideScrollRef = useRef<HTMLDivElement>(null)
  // Note 159: side by side it also takes the box's full height, so a wide
  // dialog (1440 x 900) leaves no empty space below and its sidebar scrolls
  // only when the rows really do not fit.
  const [fit, setFit] = useState<{ maxW: number | null; h: number | null; bar: number }>({ maxW: null, h: null, bar: 0 })
  useLayoutEffect(() => {
    const sec = drawingRef.current
    if (!sec) return
    const measure = () => {
      const row = sec.parentElement ? getComputedStyle(sec.parentElement).flexDirection === 'row' : false
      const hint = sec.querySelector<HTMLElement>('[data-drawing-hint]')
      const room = sec.clientHeight - (hint ? hint.offsetHeight + 12 : 0)
      const maxW = row && room > 0 ? Math.floor(Math.max(380, room) * ratio) : null
      const h = row && room > 0 ? Math.max(380, Math.floor(room)) : null
      const s = sideScrollRef.current
      const bar = s ? s.offsetWidth - s.clientWidth : 0
      setFit(f => (f.maxW === maxW && f.h === h && f.bar === bar ? f : { maxW, h, bar }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(sec)
    if (sideScrollRef.current) ro.observe(sideScrollRef.current)
    if (sideScrollRef.current?.firstElementChild) ro.observe(sideScrollRef.current.firstElementChild)
    return () => ro.disconnect()
  }, [ratio])
  const menuItem = menu ? byId.get(menu.id) : undefined
  const menuAt = menu ? where(menu.id) : 'none'

  return (
    <OverlayPortal>
      <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
      <span id="preview-chip-hint" className="sr-only">{i18nT('nav.layout_preview_chip_hint')}</span>
      {/* An opaque backdrop: the real window waits behind it until Done. A
          press on it leaves, asking first when something changed. */}
      <div className="fixed inset-0 z-[85] bg-bg/95 backdrop-blur-[1px]" aria-hidden="true" onPointerDown={leave} />
      {/* Note 25: the dialog keeps one height whatever the window's; a window
          shorter than it scrolls this layer instead (safe centring). */}
      <div className="pointer-events-none fixed inset-0 z-[86] flex items-start justify-center overflow-y-auto p-[clamp(12px,4vw,48px)] [&>*]:my-auto">
        {/* The dialog owns Escape and keeps Tab inside it (modal). */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-title"
          aria-describedby="preview-hint"
          tabIndex={-1}
          onKeyDown={onDialogKey}
          // A fixed size: switching tabs, searching or a window resize never
          // changes its height (note 25); the list and drawing scroll inside.
          data-fixed-height="680"
          className="pointer-events-auto relative flex shrink-0 outline-none h-[680px] w-[min(1080px,100%)] flex-col overflow-hidden rounded-2xl border border-border bg-bg-elevated text-text shadow-2xl"
          data-testid="layout-preview-editor"
        >
          <header className="flex items-start gap-3 border-b border-border px-5 pt-4 pb-3">
            <div className="min-w-0 flex-1">
              <h2 id="preview-title" className="m-0 text-[16px] font-semibold text-text">{i18nT('nav.rail_customize_title')}</h2>
              <p id="preview-hint" className="m-0 mt-0.5 truncate text-[12px] text-muted" title={i18nT('nav.layout_preview_hint')}>{i18nT('nav.layout_preview_hint')}</p>
            </div>
            <button
              type="button"
              onClick={leave}
              aria-label={i18nT('nav.layout_preview_close')}
              title={i18nT('nav.layout_preview_close')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-none bg-transparent text-muted hover:bg-bg-hover hover:text-text cursor-pointer"
            >
              <X size={16} />
            </button>
          </header>

          {/* Note 132: as the window narrows, the Not shown list narrows
              first (its chips wrap); below ~820px of dialog it stacks under
              the drawing, and the body scrolls inside the fixed-size dialog.
              Note 142: the list gives up its width first (shrink 100 against
              the drawing's 1, from a 720px drawing), down to its 180px
              minimum, and the drawing's sidebar keeps 172px, so the
              drawing's labels are not cut at 1100 or 1024px. */}
          <div className="@container min-h-0 flex-1 overflow-y-auto">
          <div className="flex min-h-full flex-col-reverse gap-5 px-5 py-4 @[820px]:h-full @[820px]:flex-row @[820px]:overflow-hidden">
            {side === 'palette' && palette()}
            {/* The list: Built in and Yours, searchable. */}
            {side === 'list' && <section className="flex min-h-0 w-[300px] min-w-[240px] shrink-0 flex-col" aria-label={i18nT('nav.layout_preview_items')}>
              <div role="tablist" aria-label={i18nT('nav.layout_preview_items')} className="mb-2 flex gap-4 border-b border-border">
                {(['builtin', 'yours'] as const).map(t => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    tabIndex={tab === t ? 0 : -1}
                    onClick={() => setTab(t)}
                    onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setTab(tab === 'builtin' ? 'yours' : 'builtin') } }}
                    className={`-mb-px border-0 border-b-2 bg-transparent px-0.5 pb-1.5 text-[13px] cursor-pointer ${tab === t ? 'border-text-strong font-semibold text-text-strong' : 'border-transparent text-muted hover:text-text'}`}
                  >
                    {i18nT(t === 'builtin' ? 'nav.layout_col_builtin' : 'nav.layout_col_yours')} <span className="font-normal text-muted">{counts[t]}</span>
                  </button>
                ))}
              </div>
              <label className="mb-2 flex items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-1.5 focus-within:border-accent">
                <Search size={14} aria-hidden="true" className="shrink-0 text-muted" />
                <input
                  data-autofocus
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder={i18nT('nav.rail_palette_search')}
                  aria-label={i18nT('nav.rail_palette_search')}
                  className="min-w-0 flex-1 border-none bg-transparent text-[13px] text-text outline-none placeholder:text-muted"
                />
              </label>
              <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto" data-testid="preview-list">
                {rows.length === 0 && (
                  <p className="m-0 px-2 py-6 text-center text-[13px] text-muted">
                    {q ? i18nT('nav.rail_palette_no_results', { query: query.trim() }) : i18nT('nav.layout_col_yours_empty')}
                  </p>
                )}
                {/* Grouped by area in the drawing's own order, so a chip moved
                    in the drawing moves its row here too. */}
                {([...ZONES, 'none'] as const).map(z => {
                  const inTab = new Set(rows.map(x => x.id))
                  const ids = z === 'none' ? rows.filter(x => where(x.id) === 'none').map(x => x.id)
                    : [...(z === 'sidebar' && logoPlaced && inTab.has(LOGO_ITEM) ? [LOGO_ITEM] : []), ...inZone(z).filter(id => inTab.has(id))]
                  if (ids.length === 0) return null
                  return (
                    <section key={z} aria-label={placeName(z)} data-preview-group={z} className="mb-2">
                      <h3 className="m-0 px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
                        {placeName(z)} <span className="font-normal">{ids.length}</span>
                      </h3>
                      <ul className="m-0 list-none p-0">
                        {ids.map(id => {
                          const x = byId.get(id)!
                          const lit = hot === id || menu?.id === id
                          return (
                            // The drag is a pointer convenience; the row's buttons move, hide or show it.
                            // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
                            <li
                              key={id}
                              data-preview-row={id}
                              draggable
                              onDragStart={e => startItemDrag(e, id)}
                              onPointerEnter={() => setHot(id)}
                              onPointerLeave={() => setHot(h => (h === id ? null : h))}
                              className={`group/row flex items-center gap-2 rounded-lg px-2 py-1.5 cursor-grab active:cursor-grabbing ${lit ? 'bg-bg-hover ring-1 ring-text/40' : 'hover:bg-bg-hover'}`}
                            >
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted">{x.meta.icon}</span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[13px]">{x.meta.label}</span>
                                <span className="block truncate text-[11px] text-muted">
                                  {categoryLabel(x.category)}{x.detail && repeated.has(x.meta.label) ? ` · ${x.detail}` : ''}
                                </span>
                              </span>
                              {z !== 'none' && id === LOGO_ITEM && <span aria-hidden="true" className="w-12 shrink-0" />}
                              {z !== 'none' && id !== LOGO_ITEM && (
                                <span className="flex shrink-0 items-center">
                                  {[true, false].map(earlier => {
                                    const ok = canStep(id, earlier)
                                    // A bar's rows step left and right (‹ ›), the sidebar's up and down (˄ ˅).
                                    const bar = z === 'top' || z === 'bottom'
                                    const key = bar ? (earlier ? 'nav.layout_move_left' : 'nav.layout_move_right') : (earlier ? 'nav.layout_move_up' : 'nav.layout_move_down')
                                    const Icon = bar ? (earlier ? ChevronLeft : ChevronRight) : (earlier ? ChevronUp : ChevronDown)
                                    return (
                                      <button
                                        key={String(earlier)}
                                        type="button"
                                        disabled={!ok}
                                        onClick={() => step(id, earlier ? earlierKey(z) : laterKey(z))}
                                        aria-label={i18nT(key, { item: x.meta.label })}
                                        title={i18nT(key, { item: x.meta.label })}
                                        className="flex h-6 w-6 items-center justify-center rounded-md border-none bg-transparent text-muted hover:bg-bg-elevated hover:text-text cursor-pointer disabled:opacity-30 disabled:cursor-default"
                                      >
                                        <Icon size={14} />
                                      </button>
                                    )
                                  })}
                                </span>
                              )}
                              {/* Hide a placed item; show one that is not shown (in the sidebar). */}
                              {(z === 'none' || canRemove(id)) && <button
                                type="button"
                                onClick={() => toggle(id)}
                                aria-label={i18nT(z === 'none' ? 'nav.layout_preview_show_item' : 'nav.layout_preview_hide_item', { item: x.meta.label })}
                                title={i18nT(z === 'none' ? 'nav.layout_preview_show_item' : 'nav.layout_preview_hide_item', { item: x.meta.label })}
                                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-bg text-muted hover:text-text cursor-pointer"
                              >
                                {z === 'none' ? <Plus size={13} /> : <EyeOff size={13} />}
                              </button>}
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  )
                })}
              </div>
            </section>}

            {/* The drawing of the window. */}
            <section ref={drawingRef} className="flex min-w-0 shrink-0 flex-col @[820px]:min-h-0 @[820px]:min-w-[540px] @[820px]:flex-[1_1_720px] @[820px]:overflow-y-auto" aria-label={i18nT('nav.layout_preview_drawing')}>
              {/* Note 1: the drawing keeps its proportions and a minimum
                  height instead of shrinking to fit, so this section scrolls
                  when the window is short; the sidebar inside scrolls too. */}
              <div className="relative mx-auto w-full shrink-0" style={{ aspectRatio: fit.h ? undefined : `${ratio}`, height: fit.h ?? undefined, minHeight: 380, maxWidth: fit.maxW ?? undefined }}>
                <div data-chrome-drawing={chromeLook === 'current' ? undefined : chromeLook} className="absolute inset-0 grid gap-1.5 rounded-xl border border-border bg-bg p-1.5" style={{ gridTemplateColumns: `minmax(${172 + fit.bar}px, 24%) 1fr`, gridTemplateRows: '40px 1fr 40px' }}>
                  <div style={{ gridColumn: '1 / 3', gridRow: '1' }}>{zoneBody('top')}</div>
                  {/* Note 129: the bottom bar runs the full width under the sidebar, as in the window; Account & Settings ends the sidebar just above it. */}
                  <div ref={sideScrollRef} style={{ gridColumn: '1', gridRow: '2' }} className="min-h-0 overflow-y-auto overscroll-contain" data-testid="preview-sidebar-scroll">{zoneBody('sidebar')}</div>
                  {/* The page: a plain area (removing an item is a menu choice). */}
                  <div style={{ gridColumn: '2', gridRow: '2' }} data-drawing-page="" className="flex items-center justify-center rounded-lg bg-text/5">
                    {/* Checkpoint 96: the lock 1b shows, not the word "Page". */}
                    <span role="img" aria-label={i18nT('nav.layout_quiet_page_locked')} title={i18nT('nav.layout_quiet_page_locked')} data-testid="preview-page-lock" className="pointer-events-none flex h-7 w-7 items-center justify-center rounded-full border border-border bg-bg-elevated text-muted shadow-sm">
                      <Lock size={13} aria-hidden="true" />
                    </span>
                  </div>
                  <div style={{ gridColumn: '1 / 3', gridRow: '3' }}>{zoneBody('bottom')}</div>
                </div>
              </div>

              <p data-drawing-hint="" className="m-0 mt-3 text-[12px] text-muted">{i18nT(side === 'palette' ? 'nav.layout_preview_palette_hint_drawing' : 'nav.layout_preview_menu_hint')}</p>
            </section>
          </div>
          </div>

          <footer className="flex items-center gap-2 border-t border-border px-5 py-3">
            <Btn onClick={() => { reset(); setSelected(null) }}>{i18nT('nav.rail_reset')}</Btn>
            <span className="flex-1" />
            <Btn onClick={cancel}>{i18nT('nav.layout_preview_cancel')}</Btn>
            <Btn primary onClick={done}>{i18nT('nav.rail_done')}</Btn>
          </footer>

          {menu && menuItem && (menuAt !== 'none' || side === 'palette') && (
            <>
              <div className="fixed inset-0 z-[88]" aria-hidden="true" onPointerDown={() => setMenu(null)} />
              <div
                role="menu"
                tabIndex={-1}
                aria-label={i18nT(menuAt === 'none' ? 'nav.layout_preview_palette_menu' : 'nav.layout_kbd_menu', { item: menuItem.meta.label })}
                data-testid="preview-chip-menu"
                className="fixed z-[89] min-w-[200px] max-w-[280px] rounded-lg border border-border bg-bg-elevated p-1 text-text shadow-xl"
                style={{ left: Math.min(menu.x, window.innerWidth - 290), top: Math.min(menu.y, window.innerHeight - 220) }}
                ref={el => { if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>('[role="menuitem"]')?.focus() }}
                onKeyDown={e => {
                  const list = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')]
                  const i = list.indexOf(document.activeElement as HTMLElement)
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]?.focus() }
                }}
              >
                {(() => {
                  const id = menu.id
                  const label = menuItem.meta.label
                  const inBar = menuAt === 'top' || menuAt === 'bottom'
                  const items: { key: string; text: string; run: () => void; icon?: JSX.Element }[] = []
                  // A palette item (note 29): where it can be added, the keyboard path for its drag.
                  if (menuAt === 'none') for (const z of ZONES) if (placesOf(id).includes(z) ) items.push({ key: `add-${z}`, text: i18nT('nav.layout_preview_add_to', { place: zoneLabel(z) }), run: () => place(id, z, label) })
                  if (menuAt !== 'none' && canStep(id, true)) items.push({ key: 'earlier', icon: inBar ? <ArrowLeft size={13} aria-hidden="true" /> : <ArrowUp size={13} aria-hidden="true" />, text: i18nT(inBar ? 'nav.layout_move_left' : 'nav.layout_move_up', { item: label }), run: () => step(id, earlierKey(menuAt)) })
                  if (menuAt !== 'none' && canStep(id, false)) items.push({ key: 'later', icon: inBar ? <ArrowRight size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" />, text: i18nT(inBar ? 'nav.layout_move_right' : 'nav.layout_move_down', { item: label }), run: () => step(id, laterKey(menuAt)) })
                  if (menuAt !== 'none') for (const z of ZONES) if (z !== menuAt && placesOf(id).includes(z)) items.push({ key: `to-${z}`, text: i18nT('nav.layout_kbd_move_to', { place: zoneLabel(z) }), run: () => dropAt(id, z, inZone(z).length) })
                  // Note 7b: the bar's other groups by name.
                  if (menuAt === 'top' || menuAt === 'bottom') for (const x of groupMoves(menuAt, id, label)) items.push({ key: x.key, text: x.label, run: x.run })
                  if (inBar && offersStyle(id)) {
                    const icon = iconOnly(id)
                    items.push({ key: 'style', text: i18nT(icon ? (id === SEARCH_ITEM ? 'nav.layout_search_field' : 'nav.layout_style_label') : 'nav.layout_search_icon'), run: () => setIconOnly(id, !icon) })
                  }
                  if (menuAt !== 'none' && canRemove(id)) items.push({ key: 'remove', text: i18nT('nav.layout_kbd_remove'), run: () => hide(id) })
                  return items.map(x => (
                    <button
                      key={x.key}
                      type="button"
                      role="menuitem"
                      tabIndex={-1}
                      onClick={() => { x.run(); setMenu(null); focusItem(id) }}
                      className="block w-full rounded-md border-none bg-transparent px-2.5 py-1.5 text-left text-[13px] text-text cursor-pointer hover:bg-bg-hover focus-visible:bg-bg-hover outline-none"
                    >
                      <span className="inline-flex items-center gap-2">{x.icon}{x.text}</span>
                    </button>
                  ))
                })()}
              </div>
            </>
          )}

          {confirming && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-bg/60" role="presentation">
              <div role="alertdialog" aria-modal="true" aria-labelledby="preview-keep-title" aria-describedby="preview-keep-body" className="w-[min(400px,90%)] rounded-xl border border-border bg-bg-elevated p-5 text-text shadow-2xl">
                <h3 id="preview-keep-title" className="m-0 text-[15px] font-semibold">{i18nT('nav.layout_preview_keep_title')}</h3>
                <p id="preview-keep-body" className="m-0 mt-1.5 text-[13px] text-muted">{i18nT('nav.layout_preview_keep_body')}</p>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <Btn onClick={stay}>{i18nT('nav.layout_preview_keep_editing')}</Btn>
                  <Btn onClick={cancel}>{i18nT('nav.layout_preview_discard')}</Btn>
                  <Btn primary onClick={done} autoFocus>{i18nT('nav.layout_preview_keep')}</Btn>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </OverlayPortal>
  )
}
