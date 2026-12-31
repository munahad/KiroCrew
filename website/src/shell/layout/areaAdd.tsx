/**
 * Edit layout, option 1 (on the window): each area's "+" (design exploration).
 *
 * The top bar, the sidebar and the bottom bar each show a small "+" at their
 * end while editing. It opens a searchable list of the items not shown that
 * this area can hold; choosing one puts it at the area's end, where the "+"
 * sits. The list stays open after an add, so several items can be added in a
 * row (the "+" moves along with the area's end).
 *
 * Keyboard: the "+" is in the Tab order; the list's search field takes focus,
 * Up and Down move through the results, Enter adds, Escape closes the list
 * only (not edit mode) and returns focus to the "+" (WAI-ARIA combobox with a
 * listbox popup, as hiddenItemPicker.tsx).
 *
 * Checkpoint 66 (note 37): the list is grouped (addGroups.ts): Tools, Pages,
 * Apps, Bots and Recent sessions (the 5 most recent; a search finds every
 * session). Each group is a listbox group named by its heading, so screen
 * readers hear it; Up and Down move through all of them as one list.
 */
import { crewDisplayName } from '../../components/AgentSelector'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowLeftRight, Bell, Fullscreen, MessageSquare, PanelLeft, Plug, Plus, Search, SquareTerminal } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'

import CrewAvatar from '../../components/CrewAvatar'
import { membersRosterQuery } from '../../api/membersQuery'
import { useAppSelector } from '../../store'
import { groupForAdd, sessionRecency, type AddGroup } from './addGroups'
import { sessionDisplayTitle } from '../../utils/sessionDisplayTitle'

import { OverlayPortal } from '../../components/overlayRoot'
import { i18nT } from '../../i18n/t'
import { isDemoApp, matePinId, readRailLayout, sessionPinId } from '../../lib/railLayout'
import {
  CREW_BOARD_ITEM, FEEDBACK_ITEM, readFrameStyle, NEW_BOT_ITEM, FEATURE2_ITEM, FOCUS_ITEM, groupMenuOf, HISTORY_ITEM, IN_YOU_MENU, LOGO_ITEM, NEW_SESSION_ITEM, NOTIFY_ITEM, SAMPLE_EXTRA_APPS, SEARCH_ITEM, STATUS_ITEM, TERMINAL_ITEM, isSampleExtra,
  announceLayout, placesOf, readShellPlacement, zoneOf, type ShellZone,
} from '../../lib/shellLayout'
import { columnIdsOf } from '../../lib/sidebarGrid'
import { zoneLabel } from './barItems'
import { shellItemMeta } from './shellItems'
import { isShownInSidebar } from './addToSidebar'
import { readSidebarGroups } from './keyboardMove'
import { allInZone } from './pickedTemplate'

/* ── What can be added ── */

interface AppEntry { id: string; label: string; icon: ReactNode }
let shellApps: readonly AppEntry[] = []
let terminalOn = false

/** The installed apps and whether the terminal is on, as the shell last drew
 *  them (the bars register them; this module has no shell of its own). */
export function registerShellApps(apps: readonly AppEntry[], terminal: boolean): void {
  shellApps = apps
  terminalOn = terminal
}

interface AddItem { id: string; label: string; icon: ReactNode; group: AddGroup; recency?: number; detail?: string }

/** Bots and sessions the lists can offer (note 37), read by the list itself. */
export interface AddEntities {
  bots: readonly { slug: string; name: string; avatar?: unknown; display_name?: string; starred?: boolean }[]
  sessions: readonly { key: string; title?: string; last_activity_ts?: string; last_ts?: string; created?: string }[]
}
const NO_ENTITIES: AddEntities = { bots: [], sessions: [] }

/** Every item not shown on the window that `zone` can hold, by name. */
export function notShownFor(zone: ShellZone, entities: AddEntities = NO_ENTITIES): AddItem[] {
  const placement = readShellPlacement()
  const onSidebar = new Set(columnIdsOf(readSidebarGroups()))
  const out: AddItem[] = []
  const seen = new Set<string>()
  const add = (id: string, label: string | undefined, icon: ReactNode, group: AddGroup, extra: Partial<AddItem> = {}) => {
    // Never what the You menu already holds (no duplicated features).
    // Checkpoint 100: nor what a placed group menu holds (Compact).
    // Checkpoint 120: Request a Feature is in the You menu only in the menu frame.
    if (!label || seen.has(id) || (IN_YOU_MENU.includes(id) && (id !== FEEDBACK_ITEM || readFrameStyle() === 'menu')) || groupMenuOf(id)) return
    seen.add(id)
    if (!placesOf(id).includes(zone)) return
    if (zoneOf(id, placement, onSidebar.has(id)) !== null) return
    out.push({ id, label, icon, group, ...extra })
  }
  add(SEARCH_ITEM, i18nT('nav.layout_locked_search'), <Search size={16} />, 'tools')
  add(LOGO_ITEM, i18nT('nav.layout_locked_logo'), <PanelLeft size={16} />, 'tools')
  add(HISTORY_ITEM, i18nT('nav.layout_locked_back_forward'), <ArrowLeftRight size={16} />, 'tools')
  add(STATUS_ITEM, i18nT('nav.layout_status_item'), <Plug size={16} />, 'tools')
  add(NOTIFY_ITEM, i18nT('nav.layout_notifications_item'), <Bell size={16} />, 'tools')
  if (terminalOn) add(TERMINAL_ITEM, i18nT('app.terminal'), <SquareTerminal size={16} />, 'tools')
  add(FOCUS_ITEM, i18nT('app.focus_mode'), <Fullscreen size={16} />, 'tools')
  // Checkpoint 120: Request a Feature, its own item (not in the production frame's You menu).
  { const m = shellItemMeta(FEEDBACK_ITEM); if (m) add(FEEDBACK_ITEM, m.label, m.icon, 'tools') }
  // Checkpoint 66 (note 39): two shortcuts, an action and a page.
  for (const [id, group] of [[NEW_SESSION_ITEM, 'tools'], [NEW_BOT_ITEM, 'tools'], [CREW_BOARD_ITEM, 'pages']] as const) {
    const m = shellItemMeta(id)
    if (m) add(id, m.label, m.icon, group)
  }
  // Made-up placeholder (prototype only): a plain icon that opens nothing.
  const f2 = shellItemMeta(FEATURE2_ITEM)
  if (f2) add(FEATURE2_ITEM, f2.label, f2.icon, 'tools')
  for (const id of readRailLayout().hidden) {
    const m = shellItemMeta(id)
    if (m) add(id, m.label, m.icon, isDemoApp(id) || isSampleExtra(id) ? (id === FEATURE2_ITEM || id === NEW_BOT_ITEM ? 'tools' : id === CREW_BOARD_ITEM ? 'pages' : 'apps') : 'pages')
  }
  // Note 156: Task Runner's clipboard here too, as in the bars and option 3.
  for (const a of shellApps) add(a.id, a.label, a.id === 'projects' ? (shellItemMeta(a.id)?.icon ?? a.icon) : a.icon, 'apps')
  // Made-up apps (prototype only), not pinned to start with. A real
  // installed app of the same name is listed instead.
  for (const id of SAMPLE_EXTRA_APPS) {
    const m = shellItemMeta(id)
    if (m && !out.some(x => x.label === m.label)) add(id, m.label, m.icon, 'apps')
  }
  // Note 37: every Bot, and every session (the list cuts them to the recent few).
  // Checkpoint 120: a starred Bot under Bots already shows in the sidebar.
  for (const b of entities.bots) if (!(zone === 'sidebar' && isShownInSidebar(matePinId(b.slug), !!b.starred))) add(matePinId(b.slug), crewDisplayName(b as never), <CrewAvatar seed={b.name} avatar={b.avatar as never} size={16} />, 'bots')
  // Note 43: an untitled session shows the untitled label, never its key.
  for (const x of entities.sessions) add(sessionPinId(x.key), sessionDisplayTitle(x), <MessageSquare size={16} />, 'sessions', { recency: sessionRecency(x), detail: x.key.slice(-6) })
  return out
}

/* ── The "+" and its list ── */

export function AreaAddButton({ zone, onAdd, className = '', style }: {
  zone: ShellZone
  /** Put `id` at this area's end. */
  onAdd: (id: string) => void
  className?: string
  style?: CSSProperties
}) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const place = zoneLabel(zone)
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={i18nT('nav.layout_area_add', { place })}
        title={i18nT('nav.layout_area_add', { place })}
        data-testid={`layout-area-add-${zone}`}
        draggable={false}
        onClick={() => setOpen(o => !o)}
        style={style}
        className={`z-20 flex h-[22px] w-[22px] items-center justify-center rounded-md border-none bg-transparent text-muted hover:bg-text/10 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent aria-expanded:bg-text/10 aria-expanded:text-text cursor-pointer ${className}`}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
      {open && <AddList zone={zone} anchor={buttonRef} onAdd={onAdd} onClose={() => { setOpen(false); buttonRef.current?.focus() }} />}
    </>
  )
}

/** Checkpoint 96 (1b) and 98 (1c too): the always-on "Add to" choice, one
 *  radio group (arrow keys move and pick, as native radios do). Checkpoint
 *  98 (Muna): on an "All in" template the bar it is named for comes first at
 *  full weight; the other bars follow as small, muted, unboxed choices (still
 *  radios, so mouse and keyboard reach them). Otherwise today's even
 *  segmented row. */
export function AddToChoice({ zones, zone, onChange, className = '' }: {
  zones: readonly ShellZone[]
  zone: ShellZone
  onChange: (z: ShellZone) => void
  className?: string
}) {
  const id = useId()
  const main = allInZone()
  const lead = main && zones.includes(main) ? main : null
  const radio = (z: ShellZone) => <input type="radio" name={id} value={z} checked={z === zone} onChange={() => onChange(z)} className="sr-only" />
  return (
    <div role="radiogroup" aria-labelledby={`${id}-label`} className={`flex items-center gap-2 ${className}`} data-testid="layout-add-where" data-lead={lead ?? undefined}>
      <span id={`${id}-label`} className="shrink-0 text-[12px] text-muted">{i18nT('nav.layout_add_to')}</span>
      {lead ? (
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
          <label data-zone={lead} className={`mr-0.5 flex cursor-pointer items-center justify-center whitespace-nowrap rounded-lg border px-2 py-1 text-[12px] font-medium focus-within:ring-2 focus-within:ring-accent ${lead === zone ? 'border-accent/60 bg-accent-subtle text-text-strong' : 'border-border text-text hover:bg-bg-hover'}`}>
            {radio(lead)}{zoneLabel(lead)}
          </label>
          {zones.filter(z => z !== lead).map(z => (
            <label key={z} data-zone={z} data-secondary="" className={`flex cursor-pointer items-center whitespace-nowrap rounded-md px-1 py-0.5 text-[11px] focus-within:ring-2 focus-within:ring-accent ${z === zone ? 'bg-accent-subtle text-text-strong' : 'text-muted hover:bg-bg-hover hover:text-text'}`}>
              {radio(z)}{zoneLabel(z)}
            </label>
          ))}
        </div>
      ) : (
        <div className="flex min-w-0 flex-1 overflow-hidden rounded-lg border border-border">
          {zones.map((z, i) => (
            <label key={z} data-zone={z} className={`flex flex-1 cursor-pointer items-center justify-center px-1.5 py-1 text-[12px] focus-within:ring-2 focus-within:ring-inset focus-within:ring-accent ${i ? 'border-l border-border' : ''} ${z === zone ? 'bg-accent-subtle text-text-strong' : 'text-text hover:bg-bg-hover'}`}>
              {radio(z)}{zoneLabel(z)}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

/** Checkpoint 86: exported for option 4's toolbar Add, which opens it
 *  upward from the toolbar (`above`) and adds to the sidebar. */
export function AddList({ zone: zoneProp, anchor, onAdd, onClose, above = false, zones }: {
  zone: ShellZone
  anchor: React.RefObject<HTMLButtonElement | null>
  onAdd: (id: string, zone: ShellZone) => void
  onClose: () => void
  above?: boolean
  /** Checkpoint 96 (1b): offer an "Add to" choice of these places, starting
   *  at `zone`. Tab then moves inside the list; leaving it closes it. */
  zones?: readonly ShellZone[]
}) {
  const [zone, setZone] = useState<ShellZone>(zoneProp)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  // Bumped after each add, so the list drops what was just added.
  const [, setTick] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null)
  const listId = useId()

  // Read fresh on every render: the stores change under it as items are added.
  const bots = useQuery({ ...membersRosterQuery }).data
  const sessions = useAppSelector(st => st.dashboard.slots)
  const items = notShownFor(zone, { bots: bots ?? [], sessions })
  const q = query.trim().toLowerCase()
  const sections = groupForAdd(items, query)
  const results = sections.flatMap(x => x.items)
  // Note 43: names shown more than once get their short tag under them.
  const repeated = new Set(results.map(x => x.label).filter((l, i, all) => all.indexOf(l) !== i))
  useEffect(() => { setActive(a => Math.min(a, Math.max(0, results.length - 1))) }, [results.length])
  useEffect(() => { setActive(0) }, [q])

  // Right next to its "+", never over it (checkpoint 56): upward from the
  // bottom bar, its bottom edge just above the "+"; below the "+" in the top
  // bar, kept on screen; beside it in the sidebar, its top level with the "+"
  // (or its bottom, near the window's foot).
  useLayoutEffect(() => {
    const r = anchor.current?.getBoundingClientRect()
    if (!r) return
    const W = 260, GAP = 6
    if (zone === 'bottom' || above) {
      setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - W - 8)), bottom: window.innerHeight - r.top + GAP, maxHeight: Math.min(360, r.top - GAP - 8) })
    } else if (zone === 'top') {
      // At the bar's right end, its right edge lines up with the "+".
      const left = r.left + W > window.innerWidth - 8 ? r.right - W : r.left
      setPos({ left: Math.max(8, left), top: r.bottom + GAP, maxHeight: Math.min(360, window.innerHeight - r.bottom - GAP - 8) })
    } else {
      const left = Math.min(r.right + GAP, window.innerWidth - W - 8)
      const room = window.innerHeight - r.top - 8
      setPos(room >= 240
        ? { left, top: r.top, maxHeight: Math.min(360, room) }
        : { left, bottom: window.innerHeight - r.bottom, maxHeight: Math.min(360, r.bottom - 8) })
    }
  }, [anchor, zone, above])
  const placed = pos !== null
  useEffect(() => { if (placed) inputRef.current?.focus() }, [placed])
  // A press outside closes it.
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      if (!popRef.current?.contains(t) && !anchor.current?.contains(t)) onClose()
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [anchor, onClose])
  // Escape closes the list only, wherever focus is; it is marked handled so
  // edit mode stays on.
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [onClose])
  useEffect(() => {
    popRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }, [active])

  const pick = (x: AddItem) => {
    onAdd(x.id, zone)
    announceLayout(i18nT('nav.layout_added', { item: x.label, place: zoneLabel(zone) }))
    setQuery('')
    setTick(t => t + 1)
    inputRef.current?.focus()
  }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (results.length) setActive(i => (i + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const x = results[active]
      if (x) pick(x)
    } else if (e.key === 'Tab' && !zones) {
      onClose()
    }
  }

  return (
    <OverlayPortal>
      <div
        ref={popRef}
        data-testid={`layout-area-add-list-${zoneProp}`}
        // With the "Add to" choice, Tab moves inside; focus leaving closes it.
        onBlur={zones ? e => { const to = e.relatedTarget as Node | null; if (to && !popRef.current?.contains(to)) onClose() } : undefined}
        className="fixed z-[86] flex w-[260px] flex-col overflow-hidden rounded-xl border border-border bg-bg-elevated text-text shadow-2xl"
        style={pos ? { left: pos.left, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight } : { visibility: 'hidden' }}
      >
        {zones && <AddToChoice zones={zones} zone={zone} onChange={setZone} className="mx-2 mt-2" />}
        <label className="m-2 flex items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-1.5 focus-within:border-accent">
          <Search size={14} aria-hidden="true" className="shrink-0 text-muted" />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
            aria-autocomplete="list"
            aria-label={i18nT('nav.layout_add_item_search')}
            placeholder={i18nT('nav.layout_add_item_search')}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onKey}
            className="min-w-0 flex-1 border-none bg-transparent text-[13px] text-text outline-none placeholder:text-muted"
          />
        </label>
        <div id={listId} role="listbox" aria-label={i18nT('nav.layout_area_add', { place: zoneLabel(zone) })} className="min-h-0 flex-1 overflow-y-auto px-1 pb-1">
          {results.length === 0 && (
            <div className="px-2 py-6 text-center text-[13px] text-muted">
              {q ? i18nT('nav.rail_palette_no_results', { query: query.trim() }) : i18nT('nav.layout_area_add_none')}
            </div>
          )}
          {sections.map(sec => {
            const headId = `${listId}-g-${sec.group}`
            return (
              <div key={sec.group} role="group" aria-labelledby={headId} data-testid={`layout-area-add-group-${sec.group}`}>
                <div id={headId} role="presentation" className="px-2 pb-0.5 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted">{sec.title}</div>
                {sec.items.map(x => {
                  const i = results.indexOf(x)
                  return (
                    // The search field owns the keyboard (combobox): Up, Down and
                    // Enter act on the active option, so options take no keys.
                    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/interactive-supports-focus
                    <div
                      key={x.id}
                      id={`${listId}-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={i === active}
                      onPointerEnter={() => setActive(i)}
                      onClick={() => pick(x)}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1.5 cursor-pointer ${i === active ? 'bg-bg-hover' : ''}`}
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted">{x.icon}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px]">{x.label}</span>
                        {x.detail && repeated.has(x.label) && <span className="block truncate text-[11px] text-muted">{x.detail}</span>}
                      </span>
                      <Plus size={13} aria-hidden="true" className={`shrink-0 text-muted ${i === active ? 'opacity-100' : 'opacity-0'}`} />
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </OverlayPortal>
  )
}
