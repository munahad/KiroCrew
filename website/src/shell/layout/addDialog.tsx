/**
 * Option 1c's Add (design exploration, checkpoint 96): a dialog instead of
 * 1b's list, to compare the two.
 *
 * It shows the items not on the window, in the same groups as every add list
 * (addGroups.ts), with a search. Two ways to add:
 *  - Drag an item from the dialog onto the top bar, the sidebar or the
 *    bottom bar. While it is dragged the dialog steps aside (it is hidden,
 *    the drag goes on), then comes back so more can be added.
 *  - No drag (WCAG 2.5.7): pick an item (click, or Enter / Space on it),
 *    then one of the "Add to" buttons at the foot.
 *
 * A dialog by WAI-ARIA: role="dialog", aria-modal, named by its title; focus
 * goes to the search on open, Tab stays inside, Escape or Close closes it,
 * and focus goes back to the Add button.
 */
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { GripVertical, Search, X } from 'lucide-react'

import { Btn } from '../../components/ui'
import { OverlayPortal } from '../../components/overlayRoot'
import { membersRosterQuery } from '../../api/membersQuery'
import { useAppSelector } from '../../store'
import { i18nT } from '../../i18n/t'
import { announceLayout, useChromeDrag, type ShellZone } from '../../lib/shellLayout'
import { groupForAdd } from './addGroups'
import { notShownFor } from './areaAdd'
import { startItemDrag, zoneLabel } from './barItems'

const ZONES: readonly ShellZone[] = ['top', 'sidebar', 'bottom']

export function AddDialog({ onAdd, onClose }: { onAdd: (id: string, zone: ShellZone) => void; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [, setTick] = useState(0)
  const [aside, setAside] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const bots = useQuery({ ...membersRosterQuery }).data
  const sessions = useAppSelector(st => st.dashboard.slots)
  // notShownFor asks per place; the sidebar takes every item.
  const items = notShownFor('sidebar', { bots: bots ?? [], sessions })
  const sections = groupForAdd(items, query)
  const pickedItem = items.find(x => x.id === picked) ?? null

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

  const addTo = (zone: ShellZone) => {
    if (!pickedItem) return
    onAdd(pickedItem.id, zone)
    announceLayout(i18nT('nav.layout_added', { item: pickedItem.label, place: zoneLabel(zone) }))
    setPicked(null)
    setTick(x => x + 1)
    input.current?.focus()
  }
  const onDragStart = (e: DragEvent<HTMLElement>, id: string) => {
    startItemDrag(e, id)
    // Hidden after the drag has begun; hiding at once would cancel it.
    window.setTimeout(() => setAside(true), 0)
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return
    const list = [...(box.current?.querySelectorAll<HTMLElement>('input, button:not([disabled]), [role="option"]') ?? [])]
    if (!list.length) return
    const i = list.indexOf(document.activeElement as HTMLElement)
    const to = e.shiftKey ? (i <= 0 ? list.length - 1 : i - 1) : (i === list.length - 1 ? 0 : i + 1)
    e.preventDefault()
    list[to]?.focus()
  }

  return (
    <OverlayPortal>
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
                  aria-selected={picked === x.id}
                  draggable
                  onDragStart={e => onDragStart(e, x.id)}
                  onClick={() => setPicked(p => (p === x.id ? null : x.id))}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPicked(p => (p === x.id ? null : x.id)) } }}
                  data-testid={`layout-add-dialog-item-${x.id}`}
                  className={`flex cursor-grab items-center gap-2 rounded-lg px-2 py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing ${picked === x.id ? 'bg-accent-subtle' : 'hover:bg-bg-hover'}`}
                >
                  <GripVertical size={12} aria-hidden="true" className="shrink-0 text-muted" />
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center text-muted">{x.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px]">{x.label}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
          <span className="mr-auto min-w-0 truncate text-[12px] text-muted" aria-live="polite">
            {pickedItem ? i18nT('nav.layout_add_dialog_picked', { item: pickedItem.label }) : i18nT('nav.layout_add_dialog_pick_first')}
          </span>
          {ZONES.map(z => (
            <Btn key={z} disabled={!pickedItem} onClick={() => addTo(z)} data-testid={`layout-add-dialog-to-${z}`}>
              {/* Sentence case: "Add to top bar". */}{i18nT('nav.layout_add_dialog_to', { place: zoneLabel(z).toLowerCase() })}
            </Btn>
          ))}
        </div>
      </div>
    </OverlayPortal>
  )
}
