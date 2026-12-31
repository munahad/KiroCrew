import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DndContext, closestCenter, DragOverlay, type DragEndEvent, type DragMoveEvent, type DragStartEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'

import { GripVertical } from 'lucide-react'

import { useDndSensors } from '../../hooks/useDndSensors'
import { haptic } from '../../lib/haptic'
import { i18nT } from '../../i18n/t'
import {
  APPS_GROUP_ID, FALLBACK_GROUP_ID, applyVisibleOrder, commitRail, flattenRailGroups, isEntityPin, renameGroup, readRailLayout, removePin, resolveRailLayout, setRailLabel, updateRail,
  isUserSection, useRailLayout, writeRailLayout, type RailGroup,
} from '../../lib/railLayout'
import { SortableAppNavRow } from './appRail'
import { usePersistedBool } from '../../hooks/usePersistedBool'
import { ChevronRight } from 'lucide-react'
import { RailContextMenu, groupTitle, sectionIcon, type RailItemMeta } from './railCustomize'
import { SECTION_RENAME_EVENT, deleteSection, isSectionHead, sectionActions } from './sections'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu'
import { MoreHorizontal } from 'lucide-react'
import { safeGetItem, safeSetItem } from '../../utils/safeStorage'
import { showUndo } from '../layout/undoSnackbar'
import { SECTION_REFUSED_EVENT } from '../../lib/sidebarGrid'
import { LayoutEditPanel } from '../layout/layoutEditPanel'
import { hideFromCanvas, layoutItemLabel, pageHideZoneAt, setPageHideOver, useDragOnlyEditing } from '../layout/dragOnlyEdit'
import {
  HISTORY_ITEM, NOTIFY_ITEM, announceLayout, PROFILE_ITEM, useFrameStyle, REMOTE_ITEM, SEARCH_ITEM, SIDEBAR_MEMBERSHIP_EVENT, STATUS_ITEM, barZoneAt, isSampleExtra, isWidgetItem, moveItem,
  setChromeDrag, setLayoutEditing, useChromeDrag, useLayoutEditing, type SidebarMembership,
} from '../../lib/shellLayout'
import { styleInBar } from '../../lib/barGrid'
import { barSpotAt, placeInGroup } from '../../lib/barGroups'

/** Where widgets start in the sidebar: the top of its rows, and the bottom. */
const SIDEBAR_HEAD_WIDGETS = [HISTORY_ITEM, REMOTE_ITEM, SEARCH_ITEM]
const SIDEBAR_FOOT_WIDGETS = [STATUS_ITEM, NOTIFY_ITEM, PROFILE_ITEM]
import { shellItemMeta, zonesFor } from '../layout/shellItems'
import { useIsMobile } from '../../hooks/useIsMobile'

/** No drag sensors: the phone's drawer rows do not drag. */
const NO_SENSORS: ReturnType<typeof useDndSensors> = []

import { announceMoved } from '../layout/keyboardMove'
import { OPEN_RAIL_CUSTOMIZE_EVENT } from './railSettingsFlyout'
import { RAIL_PIN_DROP_HOST_ID, useRailNativeDrop } from './railPinDrop'
import { RailRenameInput } from './railRename'
import { SidebarColumn } from './sidebarColumn'
import { NavToggle } from './appRail'
import { APPS_FOLD_LIMIT, canFold, foldedRows, useAppsExpanded } from './sectionFold'

/** Sortable id of a group's header. Prefixed so it can never equal a nav id. */
const HEADER_PREFIX = 'rail-group:'
const headerId = (groupId: string) => HEADER_PREFIX + groupId
const isHeaderId = (id: string) => id.startsWith(HEADER_PREFIX)

/**
 * Rebuild groups from the flat sortable order: each header opens its group,
 * and a row that lands above the first header joins the first group. Headers
 * never move (they are not draggable), so the group order is unchanged.
 */
export function regroupFlat(flat: readonly string[], groups: readonly RailGroup[]): RailGroup[] {
  const out: RailGroup[] = groups.map(g => ({ ...g, items: [] }))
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

/** A group header: a divider when collapsed, a title when expanded. It is a
 *  droppable slot in the flat list (so a row can be dropped at a group's top)
 *  but never draggable itself. */
/** A group's name typed in place over its header: Enter or leaving saves, Escape cancels. */
function GroupNameInput({ initial, onSave, onCancel }: { initial: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  // Focus on the next frame, as the row rename does: the right-click menu that
  // opened this is still closing, and focusing now would lose the field to it.
  const focused = useRef(false)
  useEffect(() => {
    const f = requestAnimationFrame(() => { ref.current?.focus(); ref.current?.select(); focused.current = true })
    return () => cancelAnimationFrame(f)
  }, [])
  // Checkpoint 121: in edit mode a sidebar row's content is inert (one Tab
  // stop per row), which would block typing here. The field lifts that on its
  // own row while it is open.
  // shortcut: reaches up to the row's content element; pass the renaming id to
  // sidebarColumn's ColumnRow instead if this outgrows the prototype.
  useEffect(() => {
    const host = ref.current?.closest('[data-column-row-content]')
    if (!host?.hasAttribute('inert')) return
    host.removeAttribute('inert')
    host.classList.add('[&_*]:!pointer-events-auto')
    requestAnimationFrame(() => { ref.current?.focus(); ref.current?.select() })
    return () => { host.setAttribute('inert', ''); host.classList.remove('[&_*]:!pointer-events-auto') }
  }, [])
  const finish = (save: boolean) => {
    if (done.current) return
    done.current = true
    if (save) onSave(value)
    else onCancel()
  }
  return (
    <input
      ref={ref}
      value={value}
      aria-label={i18nT('nav.rail_group_name')}
      placeholder={i18nT('nav.rail_new_group')}
      maxLength={60}
      onChange={e => setValue(e.target.value)}
      // A blur before the field ever had focus is the menu closing, not the user leaving.
      onBlur={() => { if (focused.current) finish(true) }}
      // Typing must not reach the sidebar's drag sensors.
      onPointerDown={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.key === 'Enter') { e.preventDefault(); finish(true) }
        else if (e.key === 'Escape') { e.preventDefault(); finish(false) }
      }}
      className="flex-1 min-w-0 h-6 px-1.5 -mx-1.5 rounded border border-accent bg-bg text-[13px] font-medium text-text outline-none"
    />
  )
}

function GroupHeader({ group, first, collapsed, renaming = false, onRenamed }: {
  group: RailGroup
  first: boolean
  collapsed: boolean
  /** Design exploration: the header is being renamed (Rename group, or a new group). */
  renaming?: boolean
  onRenamed?: (name: string | null) => void
}) {
  const { setNodeRef } = useSortable({ id: headerId(group.id), disabled: { draggable: true, droppable: false } })
  const title = groupTitle(group)
  // Design exploration: the base list (the shipped flat list) has no header.
  // It stays a drop slot, so a row can still be dropped at the very top.
  if (group.id === FALLBACK_GROUP_ID && !group.title) {
    return <div ref={setNodeRef} role="presentation" className="h-0" />
  }
  if (collapsed) {
    return (
      <div ref={setNodeRef} role="presentation" className={first ? 'h-0' : 'py-1.5 px-2'}>
        {!first && <div aria-hidden="true" className="h-px bg-border" />}
      </div>
    )
  }
  return (
    <div ref={setNodeRef} className={`nav-section flex items-center pl-3 pr-1 pb-1 ${first ? 'pt-1' : 'pt-3'}`}>
      {renaming && onRenamed
        ? <GroupNameInput initial={group.title ?? ''} onSave={name => onRenamed(name)} onCancel={() => onRenamed(null)} />
        : /* Clipped by nowrap/overflow in a longer locale, so `title` keeps the full string. */
          <span title={title} className="text-[13px] font-medium text-muted whitespace-nowrap overflow-hidden">{title}</span>}
    </div>
  )
}

/** Checkpoint 121: the user sections folded shut, in this browser. */
const FOLDED_KEY = 'mc-rail-sections-folded'

/** Checkpoint 114: a user section's ⋯ menu: Rename section, Delete section.
 *  Always drawn (NN/g: not only on hover), muted. Presses stop here, so the
 *  sidebar's drags never start from it. */
function SectionMenuButton({ id, name }: { id: string; name: string }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          draggable={false}
          aria-label={i18nT('nav.rail_section_menu', { name })}
          title={i18nT('nav.rail_section_menu', { name })}
          onPointerDown={stop}
          onMouseDown={stop}
          onDragStart={e => { e.preventDefault(); e.stopPropagation() }}
          data-testid={`section-menu-${id}`}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-none bg-transparent p-0 text-muted hover:bg-bg-hover hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent cursor-pointer"
        >
          <MoreHorizontal size={14} aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="right" onMouseDown={stop} onPointerDown={stop}>
        {/* Checkpoint 121: the same rows in every section menu (sections.ts). */}
        <SectionMenuRows id={id} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Read when the menu opens, so Move up / Move down match the sidebar now. */
function SectionMenuRows({ id }: { id: string }) {
  const testId = { rename: 'section-rename', reset: 'section-reset', up: 'section-move-up', down: 'section-move-down', delete: 'section-delete' } as const
  return <>{sectionActions(id).map(a => <DropdownMenuItem key={a.key} onSelect={a.run} data-testid={testId[a.key]}>{sectionIcon(a.key)}{a.label}</DropdownMenuItem>)}</>
}

/**
 * The layout-driven part of the rail: every group in the user's rail layout,
 * with its rows drag-reorderable within a group and across groups. `available`
 * is every id the rail can currently draw; `renderItem` draws one of them.
 */
export function RailGroups({ available, renderItem, collapsed, defaultGroup, meta, unpinnedApps = [], isApp = () => false, setAppPinned, skip, isActive = () => false, hasBadge = () => false }: {
  available: readonly string[]
  /** Checkpoint 80 (note 173): the page or app on screen, kept past a fold. */
  isActive?: (id: string) => boolean
  /** Note 182: whether a row shows a badge, for the dot on Show more. */
  hasBadge?: (id: string) => boolean
  /** Rows a setting hides for now (note 91). */
  skip?: (id: string) => boolean
  /** Draw one row. `label` is the user's rail-only name for it, when set.
   *  `expanded`: draw it with its label even in a collapsed sidebar (the
   *  More panel). */
  renderItem: (id: string, label?: string, expanded?: boolean) => ReactNode
  collapsed: boolean
  /** The group an id the layout never listed joins (e.g. a newly installed app). */
  defaultGroup?: (id: string) => string
  /** Label + icon of any id, including ones not on the rail (for the modal). */
  meta: (id: string) => RailItemMeta | null
  /** Apps unpinned through the Library, which owns app pinning. */
  unpinnedApps?: readonly string[]
  /** True for an installed-app id: its pin state lives in the Library's set, not the layout. */
  isApp?: (id: string) => boolean
  setAppPinned?: (id: string, pinned: boolean) => void
}) {
  const layout = useRailLayout()
  // Round 1: the phone shows the desktop's items in one list, and is not
  // editable (the phone store, lib/phoneLayout.ts, is kept but not applied).
  const phone = useIsMobile()
  // Round 1: an installed app is in the sidebar only when pinned there (listed
  // in the rail layout); apps no longer fill the sidebar on their own. The
  // rest are Not shown, and Discover still lists every app.
  const pinnedIds = useMemo(() => new Set(layout.groups.flatMap(x => x.items)), [layout.groups])
  // The made-up extras (Design Critique, Dev Fleet, Feature 2) are like apps:
  // in the sidebar only once added there.
  const shownAvailable = useMemo(() => available.filter(id => (!isApp(id) && !isSampleExtra(id)) || pinnedIds.has(id)), [available, isApp, pinnedIds])
  const allGroups = useMemo(() => {
    // Round 1: no user sections. Every row is in one list, in order.
    const g = flattenRailGroups(resolveRailLayout(layout, shownAvailable, defaultGroup))
    // Design exploration: a widget the stored layout has never listed starts
    // where the fixed widgets used to sit: Back/Forward, remote Crews and
    // search at the top, status and "You" at the bottom. Once moved, its row
    // keeps the place it was dropped in, like any other row.
    const listed = new Set(layout.groups.flatMap(x => x.items))
    const fresh = new Set(shownAvailable.filter(id => isWidgetItem(id) && !listed.has(id)))
    if (fresh.size === 0 || g.length === 0) return g
    const out = g.map(x => ({ ...x, items: x.items.filter(id => !fresh.has(id)) }))
    out[0].items.unshift(...SIDEBAR_HEAD_WIDGETS.filter(id => fresh.has(id)))
    out[out.length - 1].items.push(...SIDEBAR_FOOT_WIDGETS.filter(id => fresh.has(id)))
    return out
  }, [layout, shownAvailable, defaultGroup])
  const groups = allGroups
  const flat = useMemo(() => groups.flatMap(g => [headerId(g.id), ...g.items]), [groups])
  // Same 8px mouse threshold as the Apps list: a plain click must reach navigation.
  // The phone reorders from Edit layout's list instead: a drag here would
  // write the desktop's order.
  const dragSensors = useDndSensors({ distance: 8 })
  const sensors = phone ? NO_SENSORS : dragSensors
  const [activeId, setActiveId] = useState<string | null>(null)
  // "Edit layout" edits the real canvas in place (design exploration).
  const editing = useLayoutEditing()
  // Checkpoint 97: the Apps header folds its rows (production #51672); edit mode shows them all.
  const [appsOpen, setAppsOpen] = usePersistedBool('mc-rail-apps-open', true)
  const toggleApps = () => setAppsOpen(v => !v)
  const appsIds = new Set(allGroups.find(g => g.id === APPS_GROUP_ID)?.items ?? [])
  // Checkpoint 97: in the Default (production) frame the account row is drawn
  // in the rail's fixed foot outside edit mode, so the column leaves it out.
  const frame = useFrameStyle()
  // Checkpoint 121 (Muna): a user section folds as Apps does, the folded ones
  // kept in this browser; edit mode shows every row, as for Apps.
  const [foldedSections, setFoldedSections] = useState<string[]>(() => {
    try { const v = JSON.parse(safeGetItem(FOLDED_KEY) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [] } catch { return [] }
  })
  const toggleSection = (id: string) => setFoldedSections(list => {
    const next = list.includes(id) ? list.filter(x => x !== id) : [...list, id]
    safeSetItem(FOLDED_KEY, JSON.stringify(next))
    return next
  })
  const foldedIds = new Set(editing ? [] : allGroups.filter(g => foldedSections.includes(g.id)).flatMap(g => g.items))
  const columnSkip = (id: string) => (skip?.(id) ?? false) || (!appsOpen && !editing && appsIds.has(id) && !isWidgetItem(id)) || foldedIds.has(id) || (frame === 'production' && !editing && id === PROFILE_ITEM)
  const dragOnly = useDragOnlyEditing()
  const barDrag = useChromeDrag()
  // The profile menu opens the same editor from outside this component.
  useEffect(() => {
    const open = () => { if (!phone) setLayoutEditing(true) }
    window.addEventListener(OPEN_RAIL_CUSTOMIZE_EVENT, open)
    return () => window.removeEventListener(OPEN_RAIL_CUSTOMIZE_EVENT, open)
  }, [phone])
  // Round 1: no layout editing on the phone. Whatever started it (or a window
  // narrowed to phone size mid-edit), the phone leaves edit mode.
  useEffect(() => { if (phone && editing) setLayoutEditing(false) }, [phone, editing])
  // Unpin: apps go through the Library's set (the rail drops them via
  // `sortedAppGroup`); everything else is hidden in the layout itself.
  const unpin = useCallback((id: string) => {
    // A widget leaves the sidebar by its own place, so the panel lists it as
    // not shown and can bring it back.
    if (isWidgetItem(id)) moveItem(id, null)
    else if (isApp(id)) setAppPinned?.(id, false)
    // A pinned session or Mate has no shipped slot to remember: it just goes.
    else if (isEntityPin(id)) updateRail(l => removePin(l, id))
    else commitRail(groups.map(g => ({ ...g, items: g.items.filter(x => x !== id) })), { add: id })
  }, [groups, isApp, setAppPinned])
  const hidden = useMemo(() => {
    const avail = new Set(available)
    // Installed apps not pinned to the sidebar are Not shown too.
    const unlisted = available.filter(id => (isApp(id) || isSampleExtra(id)) && !pinnedIds.has(id))
    return [...new Set([...layout.hidden.filter(id => avail.has(id)), ...unpinnedApps, ...unlisted])]
  }, [layout.hidden, available, unpinnedApps, isApp, pinnedIds])

  const [renaming, setRenaming] = useState<string | null>(null)
  // Checkpoint 80 (note 181): the phone drawer folds Apps as the desktop does.
  const [appsExpanded, setAppsExpanded] = useAppsExpanded()
  // Design exploration: the group whose name is open for editing, if any.
  const [renamingGroup, setRenamingGroup] = useState<string | null>(null)
  // Checkpoint 114: a new section's name field is open; leaving it empty (or
  // Escape) takes the new section away again (no source for that rule).
  const freshSection = useRef<string | null>(null)
  const saveGroupName = useCallback((groupId: string, name: string | null) => {
    setRenamingGroup(null)
    const fresh = freshSection.current === groupId
    freshSection.current = null
    if (name !== null && name.trim()) commitRail(renameGroup(groups, groupId, name))
    else if (fresh) deleteSection(groupId, true)
    // Checkpoint 121: an emptied Apps name goes back to "Apps".
    else if (name !== null && groupId === APPS_GROUP_ID) commitRail(renameGroup(groups, groupId, ''))
  }, [groups])
  // Checkpoint 121: a built-in page dropped in a section goes back above it,
  // and the sidebar says why, never with no word.
  useEffect(() => {
    const on = (e: Event) => {
      const ids = (e as CustomEvent<string[]>).detail
      const name = ids.map(id => layout.labels?.[id] ?? meta(id)?.label ?? layoutItemLabel(id)).join(', ')
      const text = i18nT('nav.rail_section_refused', { item: name })
      announceLayout(text)
      showUndo({ text })
    }
    window.addEventListener(SECTION_REFUSED_EVENT, on)
    return () => window.removeEventListener(SECTION_REFUSED_EVENT, on)
  }, [layout.labels, meta])
  useEffect(() => {
    const on = (e: Event) => {
      const { id, fresh } = (e as CustomEvent<{ id: string; fresh: boolean }>).detail
      if (fresh) freshSection.current = id
      setRenamingGroup(id)
    }
    window.addEventListener(SECTION_RENAME_EVENT, on)
    return () => window.removeEventListener(SECTION_RENAME_EVENT, on)
  }, [])
  const labelOf = useCallback((id: string) => layout.labels?.[id], [layout.labels])
  const saveName = useCallback((id: string, name: string | null) => {
    setRenaming(null)
    updateRail(l => setRailLabel(l, id, name))
  }, [])
  const nativeDrop = useRailNativeDrop()
  // Design exploration: an installed app's sidebar pin lives in the Library.
  // When Edit layout moves an app into a bar (or hides it), unpin it there;
  // when it comes back to the sidebar, pin it again.
  useEffect(() => {
    const on = (e: Event) => {
      const { id, inSidebar } = (e as CustomEvent<SidebarMembership>).detail
      if (isApp(id)) setAppPinned?.(id, inSidebar)
    }
    window.addEventListener(SIDEBAR_MEMBERSHIP_EVENT, on)
    return () => window.removeEventListener(SIDEBAR_MEMBERSHIP_EVENT, on)
  }, [isApp, setAppPinned])
  // Stable: the modal memoizes on it, and its rows show rail-only names.
  const modalMeta = useCallback((id: string) => { const m = meta(id); const l = labelOf(id); return m && l ? { ...m, label: l } : m }, [meta, labelOf])

  // Design exploration: while editing the layout, a sidebar row can be dragged
  // out onto the top or bottom bar. dnd-kit drags are pointer-based, so the
  // bars' native drop handlers never see them; the rail works out which bar
  // the pointer is over and tells the zone outlines (names and highlight).
  const pointerAt = (e: DragMoveEvent | DragEndEvent) => {
    const a = e.activatorEvent as PointerEvent | MouseEvent | TouchEvent | null
    const p = a && 'touches' in a ? a.touches[0] : (a as PointerEvent | null)
    return p ? { x: p.clientX + e.delta.x, y: p.clientY + e.delta.y } : null
  }
  /** The bar under the pointer (any item), whether this item may go there,
   *  and where in it the item would land. */
  const barTarget = (e: DragMoveEvent | DragEndEvent) => {
    const id = String(e.active.id)
    const p = editing ? pointerAt(e) : null
    const bar = p ? barZoneAt(p.x, p.y) : null
    if (!bar || !p) return null
    const spot = barSpotAt(bar, p.x, id)
    const allowed = zonesFor(id).includes(bar)
    return { bar, allowed, spot }
  }
  const onDragStart = useCallback((e: DragStartEvent) => {
    haptic('medium')
    setActiveId(String(e.active.id))
    // Apps are sidebar-only here even when a page of the same id could sit in a bar.
    if (editing) setChromeDrag({ id: String(e.active.id), over: null, lineX: null, group: null, index: null })
  }, [editing])
  // Option 1 (drag only): a row dropped on the faded page is hidden.
  const overPage = (e: DragMoveEvent | DragEndEvent) => {
    if (!dragOnly) return false
    const p = pointerAt(e)
    return !!p && pageHideZoneAt(p.x, p.y)
  }
  const onDragMove = (e: DragMoveEvent) => {
    if (!editing) return
    const t = barTarget(e)
    setChromeDrag({ over: t?.bar ?? null, lineX: null, group: t?.allowed ? t.spot?.group ?? null : null, index: t?.allowed ? t.spot?.index ?? null : null })
    setPageHideOver(!t && overPage(e))
  }
  const onDragCancel = useCallback(() => { setActiveId(null); setChromeDrag(null); setPageHideOver(false) }, [])
  const onDragEnd = useCallback((e: DragEndEvent) => {
    setActiveId(null)
    setChromeDrag(null)
    setPageHideOver(false)
    const t = barTarget(e)
    if (!t && overPage(e)) {
      const id = String(e.active.id)
      haptic('light')
      hideFromCanvas(id, labelOf(id) ?? meta(id)?.label)
      return
    }
    if (t) {
      // Over a bar that cannot take it: no move, and the item slides back.
      if (!t.allowed) return
      const id = String(e.active.id)
      haptic('light')
      placeInGroup(t.bar, id, t.spot?.group, t.spot?.index)
      announceMoved(shellItemMeta(id)?.label ?? layoutItemLabel(id), t.bar, id)
      return
    }
    const { active, over } = e
    if (!over || active.id === over.id) return
    const from = flat.indexOf(String(active.id))
    let to = flat.indexOf(String(over.id))
    if (from < 0 || to < 0) return
    // Dropping onto the FIRST header means "top of the first group", which in
    // the flat list is just below that header.
    if (to === 0) to = 1
    haptic('light')
    const next = regroupFlat(arrayMove(flat, from, to), groups)
    // Merge into a fresh read: another tab may have written since this render.
    writeRailLayout(applyVisibleOrder(readRailLayout(), next))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flat, groups, editing, isApp, dragOnly])

  return (<>
    <RailContextMenu
      groups={groups}
      onUnpin={unpin}
      onCustomize={() => setLayoutEditing(true)}
      onRename={setRenaming}
      onResetName={id => saveName(id, null)}
      isRenamed={id => !!labelOf(id)}
      labelOf={id => labelOf(id) ?? meta(id)?.label ?? layoutItemLabel(id)}
    >
    {/* Drop host: sessions dragged from the chat sidebar land on the zone the
        sidebar portals in here; Mates drag natively and drop on this element. */}
    {/* Note 135: the 24px drop room below the rows only while editing, so outside it Terminal and Account & Settings sit at the sidebar's bottom. */}
    <div id={RAIL_PIN_DROP_HOST_ID} data-layout-zone="sidebar" className={`relative ${editing ? 'pb-6' : 'pb-1'}`} {...nativeDrop.handlers}>
    {/* Outside Edit layout the column draws one grey line instead (note 63). */}
    {nativeDrop.over && editing && <div aria-hidden="true" className="absolute inset-0 pointer-events-none rounded-lg border-2 border-dashed border-text/70 bg-text/5 z-10" />}
    {/* Design exploration: the desktop sidebar is a column of rows where every
        row stays where it was dropped (sidebarColumn.tsx). The phone keeps
        the plain sortable list below. */}
    {!phone && (
      <SidebarColumn
        groups={groups}
        skip={columnSkip}
        isActive={isActive}
        hasBadge={hasBadge}
        collapsed={collapsed}
        // Checkpoint 65 (note 16): a widget's visible name, never its id.
        labelOf={id => labelOf(id) ?? meta(id)?.label ?? layoutItemLabel(id)}
        groupTitle={groupTitle}
        renderHeader={g => (
          <div role="presentation" className="w-full">
            {collapsed
              ? <div aria-hidden="true" className="h-px bg-border mx-2" />
              : g.id === APPS_GROUP_ID && !editing && renamingGroup !== g.id
                // Checkpoint 97: production's Apps header folds its rows with › (#51672).
                ? (
                  // Checkpoint 121: the Apps heading has the section ⋯ too (rename, move).
                  <div className="flex w-full items-center" data-rail-section={g.id}>
                    <button
                      type="button"
                      data-testid="apps-section-toggle"
                      onClick={toggleApps}
                      aria-expanded={appsOpen}
                      className="nav-section flex min-w-0 flex-1 items-center justify-between gap-1 border-none bg-transparent pl-3 pr-1 cursor-pointer"
                    >
                      <span title={groupTitle(g)} className="text-[13px] font-medium text-muted whitespace-nowrap overflow-hidden">{groupTitle(g)}</span>
                      <ChevronRight size={14} aria-hidden="true" className={`shrink-0 text-muted transition-transform duration-200 motion-reduce:transition-none ${appsOpen ? 'rotate-90' : ''}`} />
                    </button>
                    <SectionMenuButton id={g.id} name={groupTitle(g)} />
                  </div>
                )
                : (
                <div className="nav-section flex items-center pl-3 pr-1" data-rail-section={isSectionHead(g.id) ? g.id : undefined}>
                  {renamingGroup === g.id
                    ? <GroupNameInput initial={g.title ?? (g.id === APPS_GROUP_ID ? groupTitle(g) : '')} onSave={name => saveGroupName(g.id, name)} onCancel={() => saveGroupName(g.id, null)} />
                    : isUserSection(g.id) && !editing
                      // Checkpoint 121: the same fold toggle as Apps (look, place, chevron).
                      ? (
                        <button
                          type="button"
                          data-testid={`section-toggle-${g.id}`}
                          onClick={() => toggleSection(g.id)}
                          aria-expanded={!foldedSections.includes(g.id)}
                          className="flex min-w-0 flex-1 items-center justify-between gap-1 border-none bg-transparent p-0 pr-1 cursor-pointer"
                        >
                          <span title={groupTitle(g)} className="text-[13px] font-medium text-muted whitespace-nowrap overflow-hidden">{groupTitle(g)}</span>
                          <ChevronRight size={14} aria-hidden="true" className={`shrink-0 text-muted transition-transform duration-200 motion-reduce:transition-none ${foldedSections.includes(g.id) ? '' : 'rotate-90'}`} />
                        </button>
                      )
                      : <span title={groupTitle(g)} className="min-w-0 flex-1 text-[13px] font-medium text-muted whitespace-nowrap overflow-hidden">{groupTitle(g)}</span>}
                  {/* Checkpoint 114: a section's own ⋯ (DAE SidebarGroupAction).
                      Checkpoint 121: in edit mode the row's own ⋯ (keyboardMove.tsx)
                      opens the same menu, since this one sits in the inert content. */}
                  {isSectionHead(g.id) && !editing && renamingGroup !== g.id && <SectionMenuButton id={g.id} name={groupTitle(g)} />}
                </div>
              )}
          </div>
        )}
        renderOverflowRow={id => (
          <div data-rail-item={id} className="relative">{renderItem(id, labelOf(id), true)}</div>
        )}
        renderRow={id => (
          <div data-rail-item={id} className="relative">
            {renderItem(id, labelOf(id))}
            {renaming === id && (
              <RailRenameInput
                initial={labelOf(id) ?? meta(id)?.label ?? ''}
                collapsed={collapsed}
                onSave={name => saveName(id, name)}
                onCancel={() => setRenaming(null)}
              />
            )}
          </div>
        )}
      />
    )}
    {phone && (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
      <SortableContext items={flat} strategy={verticalListSortingStrategy}>
        {groups.map((g, gi) => {
          // Checkpoint 80 (note 181): Apps folds after 6 in the drawer too.
          const apps = g.id === APPS_GROUP_ID ? g.items.filter(id => !isWidgetItem(id) && !(skip?.(id) ?? false)) : []
          const foldable = canFold(apps.length, APPS_FOLD_LIMIT)
          const folded = foldedRows(apps, APPS_FOLD_LIMIT, appsExpanded, isActive)
          const lastShown = foldable ? apps.filter(id => !folded.includes(id)).pop() : undefined
          const toggleApps = () => {
            setAppsExpanded(!appsExpanded)
            announceLayout(!appsExpanded ? i18nT('nav.apps_unfolded', { count: folded.length }) : i18nT('nav.apps_folded'))
          }
          return (
          <div key={g.id} role="group" aria-label={groupTitle(g)} className="flex flex-col gap-0.5" data-rail-group={g.id}>
            <GroupHeader group={g} first={gi === 0} collapsed={collapsed} renaming={renamingGroup === g.id} onRenamed={name => saveGroupName(g.id, name)} />
            {g.items.filter(id => !folded.includes(id)).flatMap(id => [(
              <SortableAppNavRow key={id} id={id}>
                <div
                  data-rail-item={id}
                  // Design exploration: while editing the layout, hovering a row shows
                  // it can be picked up, the same way the Edit layout panel's rows do
                  // (grey hover, muted grip, grab cursor).
                  className={`relative ${editing ? 'group/edit rounded-lg cursor-grab active:cursor-grabbing hover:bg-bg-hover [&_*]:cursor-grab active:[&_*]:cursor-grabbing' : ''}`}
                >
                  {renderItem(id, labelOf(id))}
                  {editing && <GripVertical size={13} aria-hidden="true" className="absolute left-0 top-1/2 -translate-y-1/2 z-10 text-muted opacity-0 group-hover/edit:opacity-100 pointer-events-none" />}
                  {renaming === id && (
                    <RailRenameInput
                      initial={labelOf(id) ?? meta(id)?.label ?? ''}
                      collapsed={collapsed}
                      onSave={name => saveName(id, name)}
                      onCancel={() => setRenaming(null)}
                    />
                  )}
                </div>
              </SortableAppNavRow>
            ), ...(id === lastShown ? [
              <div key="apps-fold" data-testid="apps-fold">
                <NavToggle collapsed={collapsed} expanded={appsExpanded} hiddenCount={folded.length} onClick={toggleApps} dot={folded.some(hasBadge)} tall />
              </div>,
            ] : [])])}
          </div>
          )
        })}
      </SortableContext>
      {/* Over a bar that shows icons only, the dragged row turns into the
          icon chip it will become, so the drop holds no surprise. */}
      <DragOverlay>{activeId ? (barDrag.over && styleInBar(barDrag.over, activeId) === 'icon' && meta(activeId)
        ? <span className="inline-flex h-7 w-8 items-center justify-center rounded-md border border-accent bg-bg-elevated text-text shadow-lg">{meta(activeId)!.icon}</span>
        : renderItem(activeId, labelOf(activeId))) : null}</DragOverlay>
    </DndContext>
    )}
    </div>
    </RailContextMenu>
    {editing && !dragOnly && !phone && (
      <LayoutEditPanel
        groups={allGroups}
        hidden={hidden}
        meta={modalMeta}
        isApp={isApp}
        setAppPinned={setAppPinned}
      />
    )}
  </>)
}

/** Sortable id of a group header, for tests that build a flat order. */
export { headerId as railGroupHeaderId }
