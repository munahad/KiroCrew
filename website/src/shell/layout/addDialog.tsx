/**
 * Option 1c's Add (design exploration, checkpoint 96): a dialog instead of
 * 1b's list, to compare the two.
 *
 * It shows the items not on the window, in the same groups as every add list
 * (addGroups.ts), with a search. Two ways to add:
 *  - Drag an item from the dialog onto the top bar, the sidebar or the
 *    bottom bar. While it is dragged the dialog steps aside (it is hidden,
 *    the drag goes on), then comes back so more can be added.
 *  - No drag (WCAG 2.5.7): choose the bar in "Add to" at the top, then
 *    click an item (or Enter / Space on it): it goes to that bar at once.
 *    Checkpoint 98 (Muna): the choice is always on, and holds hidden bars
 *    too, which come back with only that item. It starts on the bar an "All
 *    in" template is named for, else on the sidebar (AddToChoice).
 *
 * A dialog by WAI-ARIA: role="dialog", aria-modal, named by its title; focus
 * goes to the search on open, Tab stays inside (Close, the "Add to" group as
 * one stop, the search, the items), Escape or Close closes it,
 * and focus goes back to the Add button.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { GripVertical, Plus, Search, X } from 'lucide-react'

import { OverlayPortal } from '../../components/overlayRoot'
import { membersRosterQuery } from '../../api/membersQuery'
import { useAppSelector } from '../../store'
import { i18nT } from '../../i18n/t'
import { RAIL_PIN_MIME } from '../../lib/railLayout'
import { announceLayout, placesOf, readChromeDrag, useChromeDrag, type ShellZone } from '../../lib/shellLayout'
import { groupForAdd } from './addGroups'
import { AddToChoice, notShownFor } from './areaAdd'
import { allInZone } from './pickedTemplate'
import { startItemDrag, zoneLabel } from './barItems'
import { layoutItemLabel } from './dragOnlyEdit'

const ZONES: readonly ShellZone[] = ['top', 'sidebar', 'bottom']

export function AddDialog({ onAdd, onClose }: { onAdd: (id: string, zone: ShellZone) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [zone, setZone] = useState<ShellZone>(() => allInZone() ?? 'sidebar')
  const [, setTick] = useState(0)
  const [aside, setAside] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const bots = useQuery({ ...membersRosterQuery }).data
  const sessions = useAppSelector(st => st.dashboard.slots)
  // What the chosen bar can hold, as 1b's list.
  const items = notShownFor(zone, { bots: bots ?? [], sessions })
  const sections = groupForAdd(items, query)

  useEffect(() => { input.current?.focus() }, [])
  // A drag from here ends: the dialog comes back, with what is left.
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

  const add = (id: string, label: string) => {
    const options = [...(box.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])]
    const at = options.findIndex(el => el.dataset.itemId === id)
    onAdd(id, zone)
    announceLayout(i18nT('nav.layout_added', { item: label, place: zoneLabel(zone) }))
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
    const list = [...(box.current?.querySelectorAll<HTMLElement>('input:not([type="radio"]), input[type="radio"]:checked, button:not([disabled]), [role="option"]') ?? [])]
    if (!list.length) return
    const i = list.indexOf(document.activeElement as HTMLElement)
    const to = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i === list.length - 1 ? 0 : i + 1)
    e.preventDefault()
    list[to]?.focus()
  }

  return (
    <OverlayPortal>
      {aside && <HiddenBarSpots onDrop={(id, z) => { onAdd(id, z); announceLayout(i18nT('nav.layout_added', { item: items.find(x => x.id === id)?.label ?? layoutItemLabel(id), place: zoneLabel(z) })) }} />}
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
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
          <h2 id={titleId} className="m-0 text-base font-semibold text-text-strong">{i18nT('nav.layout_add_dialog_title')}</h2>
          <button type="button" aria-label={i18nT('nav.layout_tb_close')} onClick={onClose} className="rounded-md p-1.5 text-muted hover:bg-bg-hover hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <p className="m-0 px-5 pt-3 text-[13px] text-muted">{i18nT('nav.layout_add_dialog_hint')}</p>
        <AddToChoice zones={ZONES} zone={zone} onChange={setZone} className="mx-5 mt-3" />
        <label className="mx-5 my-3 flex items-center gap-2 rounded-lg border border-border bg-bg px-2.5 py-1.5 focus-within:border-accent">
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
        <div role="listbox" aria-label={i18nT('nav.layout_add_dialog_title')} className="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
          {sections.length === 0 && <div className="px-2 py-6 text-center text-[13px] text-muted">{i18nT('nav.layout_area_add_none')}</div>}
          {sections.map(sec => (
            <div key={sec.group} role="group" aria-label={sec.title}>
              <div role="presentation" className="px-2 pb-0.5 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted">{sec.title}</div>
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
                  className="group/opt flex cursor-grab items-center gap-2 rounded-lg px-2 py-1.5 outline-none hover:bg-bg-hover focus-visible:bg-bg-hover focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing"
                >
                  <GripVertical size={12} aria-hidden="true" className="shrink-0 text-muted" />
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted">{x.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{x.label}</span>
                  <Plus size={13} aria-hidden="true" className="shrink-0 text-muted opacity-0 group-hover/opt:opacity-100 group-focus-visible/opt:opacity-100" />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </OverlayPortal>
  )
}

/** Checkpoint 98 (Muna): while an item is dragged from the dialog, each bar
 *  that is hidden now (an "All in" template emptied it) shows as an empty drop
 *  spot at its edge of the window, laid over the page so nothing reflows. A
 *  drop there brings the bar back with only that item.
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
          className={`fixed z-[98] flex items-center justify-center rounded-lg border-2 border-dashed text-[12px] transition-colors ${over === zone ? 'border-accent bg-accent-subtle text-text-strong' : 'border-accent/50 bg-bg/70 text-muted'}`}
        >
          {zoneLabel(zone)}
        </div>
      ))}
    </>
  )
}
