/**
 * The Add window (checkpoint 114, docs/add-window-research.md): one centered
 * window for 1a, 1b and 1c, opened from the toolbar's Add item, and outside
 * edit mode from a bar's right-click menu (Add item).
 *
 *  - The bar comes first: "Add to" is a select (3 bars; DAE: under 7 choices,
 *    a select or radio group, no tabs inside a dialog). It starts on the bar
 *    that was right-clicked; from the toolbar, on the last bar used here,
 *    else the bar an "All in" template is named for, else Sidebar ("last bar
 *    used": no source).
 *  - Search at the top, focused on open; groups in sentence case (Bots,
 *    Recent sessions, Apps, Features).
 *  - A pick adds at once and the window stays open for more; Done closes it.
 *    Each add is said in the footer (DAE asks for a toast; inside the window
 *    is my choice, no source, so it is not hidden behind the backdrop).
 *  - Drag still works: drag a row onto a bar. While it is dragged the window
 *    steps aside, then comes back.
 *
 * A dialog by WAI-ARIA: role="dialog", aria-modal, named by its title; Tab
 * stays inside; Escape, Close or Done closes it, and focus goes back.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { GripVertical, Plus, Search, X } from 'lucide-react'

import { Btn } from '../../components/ui'
import { NativeSelect, NativeSelectOption } from '../../components/ui/native-select'
import { OverlayPortal } from '../../components/overlayRoot'
import { membersRosterQuery } from '../../api/membersQuery'
import { useAppSelector } from '../../store'
import { i18nT } from '../../i18n/t'
import { RAIL_PIN_MIME } from '../../lib/railLayout'
import { announceLayout, placesOf, readChromeDrag, useChromeDrag, type ShellZone } from '../../lib/shellLayout'
import { groupForAddWindow } from './addGroups'
import { notShownFor } from './areaAdd'
import { allInZone } from './pickedTemplate'
import { startItemDrag, zoneLabel } from './barItems'
import { layoutItemLabel } from './dragOnlyEdit'

const ZONES: readonly ShellZone[] = ['top', 'sidebar', 'bottom']

let lastZone: ShellZone | null = null
/** The bar the toolbar's Add item starts on: the last one used here, else
 *  the bar an "All in" template is named for, else the sidebar. */
export const lastAddZone = (): ShellZone => lastZone ?? allInZone() ?? 'sidebar'

/* ── Opening it from outside edit mode (a bar's menu) ── */
const OPEN_EVENT = 'mc:add-window-open'
/** Open the Add window with `zone` picked (normal view, a bar's menu). */
export function openAddWindow(zone: ShellZone): void {
  window.dispatchEvent(new CustomEvent<ShellZone>(OPEN_EVENT, { detail: zone }))
}
/** Render once in the shell: the Add window a bar's menu opens. */
export function AddWindowHost({ onAdd }: { onAdd: (id: string, zone: ShellZone) => void }) {
  const [zone, setZone] = useState<ShellZone | null>(null)
  const back = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const open = (e: Event) => { back.current = document.activeElement as HTMLElement | null; setZone((e as CustomEvent<ShellZone>).detail) }
    window.addEventListener(OPEN_EVENT, open)
    return () => window.removeEventListener(OPEN_EVENT, open)
  }, [])
  if (!zone) return null
  return <AddDialog zone={zone} onAdd={onAdd} onClose={() => { setZone(null); requestAnimationFrame(() => back.current?.focus?.()) }} />
}

export function AddDialog({ zone: start, onAdd, onClose }: { zone?: ShellZone; onAdd: (id: string, zone: ShellZone) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [zone, setZoneState] = useState<ShellZone>(() => start ?? lastAddZone())
  const setZone = (z: ShellZone) => { lastZone = z; setZoneState(z) }
  const [, setTick] = useState(0)
  const [aside, setAside] = useState(false)
  const [said, setSaid] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const selectId = useId()
  const bots = useQuery({ ...membersRosterQuery }).data
  const sessions = useAppSelector(st => st.dashboard.slots)
  // What the chosen bar can hold and is not on the window yet.
  const items = notShownFor(zone, { bots: bots ?? [], sessions })
  const sections = groupForAddWindow(items, query)

  useEffect(() => { input.current?.focus() }, [])
  // A drag from here ends: the window comes back, with what is left.
  const dragId = useChromeDrag().id
  const wasDragging = useRef(false)
  useEffect(() => {
    if (dragId) { wasDragging.current = true; return }
    if (!wasDragging.current) return
    wasDragging.current = false
    const t = window.setTimeout(() => { setAside(false); setTick(x => x + 1); requestAnimationFrame(() => input.current?.focus()) }, 80)
    return () => window.clearTimeout(t)
  }, [dragId])

  // Escape closes it wherever focus is (after a drag focus may be outside).
  useEffect(() => {
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault(); e.stopPropagation(); onClose()
    }
    window.addEventListener('keydown', onEsc, true)
    return () => window.removeEventListener('keydown', onEsc, true)
  }, [onClose])

  const added = (label: string, z: ShellZone) => {
    const text = i18nT('nav.layout_added', { item: label, place: zoneLabel(z) })
    announceLayout(text)
    setSaid(text)
  }
  const add = (id: string, label: string) => {
    const options = [...(box.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
    const at = options.findIndex(el => el.dataset.itemId === id)
    onAdd(id, zone)
    added(label, zone)
    setTick(x => x + 1)
    // Focus stays in the list: on the item that takes the added one's place.
    requestAnimationFrame(() => {
      const left = [...(box.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
      ;(left[Math.min(Math.max(at, 0), left.length - 1)] ?? input.current)?.focus()
    })
  }
  const onDragStart = (e: DragEvent<HTMLElement>, id: string) => {
    startItemDrag(e, id)
    // Hidden after the drag has begun; hiding at once would cancel it.
    window.setTimeout(() => setAside(true), 0)
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return
    const list = [...(box.current?.querySelectorAll<HTMLElement>('select, input, button:not([disabled]), [role="option"]') ?? [])]
    if (!list.length) return
    const i = list.indexOf(document.activeElement as HTMLElement)
    const to = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i === list.length - 1 ? 0 : i + 1)
    e.preventDefault()
    list[to]?.focus()
  }

  return (
    <OverlayPortal>
      {aside && <HiddenBarSpots onDrop={(id, z) => { onAdd(id, z); added(items.find(x => x.id === id)?.label ?? layoutItemLabel(id), z) }} />}
      <div aria-hidden="true" className={`fixed inset-0 z-[96] bg-black/40 ${aside ? 'invisible' : ''}`} onPointerDown={onClose} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKey}
        data-testid="layout-add-dialog"
        className={`fixed left-1/2 top-1/2 z-[97] flex max-h-[min(560px,80vh)] w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card text-text shadow-2xl ${aside ? 'invisible' : ''}`}
      >
        <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
          <h2 id={titleId} className="m-0 text-base font-semibold text-text-strong">{i18nT('nav.layout_add_dialog_title')}</h2>
          <button type="button" aria-label={i18nT('nav.layout_tb_close')} onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-bg-hover hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {/* Checkpoint 124 (Muna, docs/add-window-picker-placement-research.md):
            "Add to" and the search on one row, right above the list, the
            picker first so the row reads "Add to Sidebar". Below a 420 px
            window (my pick, no source) the picker drops under the search,
            still above the list. Focus starts in the search. */}
        <div className="mx-5 mb-2 mt-2 flex items-center gap-3 max-[420px]:flex-col-reverse max-[420px]:items-stretch max-[420px]:gap-2" data-testid="layout-add-where">
          <div className="flex shrink-0 items-center gap-2">
            <label htmlFor={selectId} className="shrink-0 text-[13px] text-muted">{i18nT('nav.layout_add_to')}</label>
            <NativeSelect
              id={selectId}
              value={zone}
              onChange={e => setZone(e.target.value as ShellZone)}
              className="h-8 py-1 text-[13px]"
              data-testid="layout-add-to-select"
            >
              {ZONES.map(z => <NativeSelectOption key={z} value={z}>{zoneLabel(z)}</NativeSelectOption>)}
            </NativeSelect>
          </div>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-1.5 focus-within:border-accent">
            <Search size={14} aria-hidden="true" className="shrink-0 text-muted" />
            <input
              ref={input}
              aria-label={i18nT('nav.layout_add_item_search')}
              placeholder={i18nT('nav.layout_add_item_search')}
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="min-w-0 flex-1 border-none bg-transparent text-[13px] text-text outline-none placeholder:text-muted"
            />
          </label>
        </div>
        <div role="listbox" aria-label={i18nT('nav.layout_add_dialog_title')} className="min-h-0 flex-1 overflow-y-auto border-y border-border px-3 pb-2">
          {/* Checkpoint 124: the empty line names the bar (NN/g scoped search). */}
          {sections.length === 0 && <div className="px-2 py-6 text-center text-[13px] text-muted" data-testid="layout-add-empty">{i18nT('nav.layout_add_none_in', { place: zoneLabel(zone).toLowerCase() })}</div>}
          {sections.map(sec => (
            <div key={sec.group} role="group" aria-label={sec.title} data-testid={`layout-add-group-${sec.group}`}>
              <div role="presentation" className="px-2 pb-0.5 pt-3 text-[12px] font-medium text-muted">{sec.title}</div>
              {sec.items.map(x => (
                <div
                  key={x.id}
                  role="option"
                  tabIndex={0}
                  aria-selected={false}
                  data-item-id={x.id}
                  draggable
                  onDragStart={e => onDragStart(e, x.id)}
                  onClick={() => add(x.id, x.label)}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); add(x.id, x.label) } }}
                  data-testid={`layout-add-dialog-item-${x.id}`}
                  className="group/opt flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 outline-none hover:bg-bg-hover focus-visible:bg-bg-hover focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <GripVertical size={12} aria-hidden="true" className="shrink-0 cursor-grab text-muted opacity-0 group-hover/opt:opacity-100 group-focus-visible/opt:opacity-100" />
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted">{x.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{x.label}</span>
                  <Plus size={13} aria-hidden="true" className="shrink-0 text-muted opacity-0 group-hover/opt:opacity-100 group-focus-visible/opt:opacity-100" />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-end gap-3 px-5 py-3">
          <span role="status" className="min-w-0 flex-1 truncate text-[12px] text-muted" data-testid="layout-add-said">{said}</span>
          <Btn primary onClick={onClose} data-testid="layout-add-done">{i18nT('nav.layout_add_done')}</Btn>
        </div>
      </div>
    </OverlayPortal>
  )
}

/** Checkpoint 98 (Muna): while an item is dragged from the window, each bar
 *  that is hidden now (an "All in" template emptied it) shows as an empty drop
 *  spot at its edge of the window, laid over the page so nothing reflows. A
 *  drop there brings the bar back with only that item. Checkpoint 114: shown
 *  by its look only, no words in it.
 *  shortcut: hidden bars are read from what the shell draws at drag start
 *  (the DOM), not from App's own flags; pass them down if this ships. */
function HiddenBarSpots({ onDrop }: { onDrop: (id: string, zone: ShellZone) => void }) {
  const [over, setOver] = useState<ShellZone | null>(null)
  const [spots] = useState(() => {
    const shell = document.querySelector<HTMLElement>('[data-testid="dashboard-shell"]')?.getBoundingClientRect()
    if (!shell) return []
    const drawn = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].some(e => e.getBoundingClientRect().width > 0)
    const top = !drawn('header.topbar-glass'), side = !drawn('nav.focus-chrome-rail'), bottom = !drawn('[data-shell-bottom-bar]')
    const id = readChromeDrag().id
    const ok = (z: ShellZone) => !id || placesOf(id).includes(z)
    const out: { zone: ShellZone; style: CSSProperties }[] = []
    const T = 36, B = 32, G = 6
    if (top && ok('top')) out.push({ zone: 'top', style: { left: shell.left + G, top: shell.top + G, width: shell.width - 2 * G, height: T } })
    if (side && ok('sidebar')) out.push({ zone: 'sidebar', style: { left: shell.left + G, top: shell.top + (top ? T + 2 * G : 46), width: 220, bottom: window.innerHeight - shell.bottom + (bottom ? B + 2 * G : G) } })
    if (bottom && ok('bottom')) out.push({ zone: 'bottom', style: { left: shell.left + G, bottom: window.innerHeight - shell.bottom + G, width: shell.width - 2 * G, height: B } })
    return out
  })
  return (
    <>
      {spots.map(({ zone, style }) => (
        <div
          key={zone}
          data-testid={`layout-add-hidden-spot-${zone}`}
          aria-hidden="true"
          style={style}
          onDragOver={e => { if (!e.dataTransfer.types.includes(RAIL_PIN_MIME)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== zone) setOver(zone) }}
          onDragLeave={() => setOver(o => (o === zone ? null : o))}
          onDrop={e => { const id = e.dataTransfer.getData(RAIL_PIN_MIME); if (!id) return; e.preventDefault(); e.stopPropagation(); setOver(null); onDrop(id, zone) }}
          className={`fixed z-[98] rounded-lg border-2 border-dashed transition-colors ${over === zone ? 'border-accent bg-accent-subtle' : 'border-accent/50 bg-bg/70'}`}
        />
      ))}
    </>
  )
}
