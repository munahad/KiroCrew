/**
 * "Add to sidebar" for one session or one Bot (checkpoint 66, note 38),
 * from its own menu, outside Edit layout too: the Slack, Notion and Linear
 * pattern, so nobody has to know that a chat can be dragged onto the sidebar.
 *
 * Not "Pin": Crew already uses Pin for pinning a chat to the top of the
 * Sessions list.
 *
 * The item joins the sidebar at its default spot (the end of its group). A
 * small message says so and offers Undo for a few seconds, which puts the
 * whole layout back as it was. When the item is already in the sidebar the
 * menu entry stays, disabled, and says so (discoverable, and it explains
 * itself), rather than vanishing.
 */
import { useEffect, useState } from 'react'
import { PanelLeft } from 'lucide-react'

import { Btn } from '../../components/ui'
import { OverlayPortal } from '../../components/overlayRoot'
import { i18nT } from '../../i18n/t'
import { readRailLayout, useRailLayout } from '../../lib/railLayout'
import { useIsMobile } from '../../hooks/useIsMobile'
import { readEditOption } from '../../lib/editOption'
import { announceLayout, isLayoutEditing, moveItem, readShellPlacement } from '../../lib/shellLayout'
import { noteMoved, restoreLayout, snapshotLayout, type LayoutSnapshot } from './dragOnlyEdit'
import { spotOf } from './keyboardMove'
import { groupOf } from '../../lib/barGroups'
import { useAboveComposer } from './aboveComposer'


/** Whether `id` is a row of the sidebar now. */
export const isInSidebar = (id: string) => readRailLayout().groups.some(g => g.items.includes(id))
export function useInSidebar(id: string): boolean {
  const layout = useRailLayout()
  return layout.groups.some(g => g.items.includes(id))
}

/* The message after an add: one at a time, newest wins. */
interface Added { label: string; before: LayoutSnapshot; at: number; moved?: boolean; kind?: SidebarChange }
/** Checkpoint 70 (note 65): what a light edit outside Edit layout did. */
export type SidebarChange = 'added' | 'moved' | 'removed'
const EVENT = 'mc:sidebar-added'
let added: Added | null = null
function setAdded(next: Added | null): void {
  added = next
  window.dispatchEvent(new Event(EVENT))
}
export const readSidebarAdded = () => added

/** Note 65: say "<item> moved · Undo" (or removed, or added) after a light edit
 *  outside Edit layout. `before` is the layout from just before it. */
export function noteSidebarChange(label: string, before: LayoutSnapshot, kind: SidebarChange): void {
  setAdded({ label, before, at: Date.now(), kind })
}

const noticeText = (a: Added) => i18nT(
  a.kind === 'moved' ? 'nav.sidebar_item_moved' : a.kind === 'removed' ? 'nav.sidebar_item_removed' : a.moved ? 'nav.moved_to_sidebar' : 'nav.added_to_sidebar',
  { item: a.label },
)

/** Put `id` in the sidebar at its default spot. Returns whether it moved.
 *  Note 47: while option 1 is open the add joins its Undo, with no separate
 *  message. Note 51: an item that sat in a bar is said to have moved. */
export function addToSidebar(id: string, label: string): boolean {
  if (isInSidebar(id)) return false
  // shortcut: an item that was Not shown has no old spot for option 1's Undo
  // to put it back to, so it keeps the message and its own Undo.
  const from = spotOf(id)
  if (isLayoutEditing() && readEditOption() === 'drag' && from) {
    moveItem(id, 'sidebar')
    noteMoved(id, label, from, true)
    announceLayout(i18nT('nav.layout_moved', { item: label, place: i18nT('nav.layout_zone_sidebar') }))
    return true
  }
  const p = readShellPlacement()
  // Note 84: "moved" only when it was really drawn in a bar's group;
  // an item that was nowhere before is "added".
  const fromBar = (p.top.includes(id) && !!groupOf('top', id)) || (p.bottom.includes(id) && !!groupOf('bottom', id))
  const before = snapshotLayout()
  moveItem(id, 'sidebar')
  setAdded({ label, before, at: Date.now(), moved: fromBar })
  return true
}

/** Undo the last add: the layout as it was before it. */
export function undoSidebarAdd(): boolean {
  if (!added) return false
  restoreLayout(added.before)
  const { label, kind } = added
  setAdded(null)
  announce(i18nT(kind === 'moved' || kind === 'removed' ? 'nav.sidebar_change_undone' : 'nav.added_to_sidebar_undone', { item: label }))
  return true
}

let announce = (_: string) => {}

const SHOW_MS = 8_000

/** The message and its Undo. Render once in the shell. */
export function SidebarAddedNotice() {
  const [a, setA] = useState(added)
  const [said, setSaid] = useState('')
  const [paused, setPaused] = useState(false)
  const phone = useIsMobile()
  const bottom = useAboveComposer(phone ? 'calc(env(safe-area-inset-bottom, 0px) + 72px)' : '24px', !!a)
  useEffect(() => {
    const sync = () => setA(added)
    window.addEventListener(EVENT, sync)
    announce = setSaid
    return () => { window.removeEventListener(EVENT, sync); announce = () => {} }
  }, [])
  useEffect(() => {
    if (!a || paused) return
    const t = window.setTimeout(() => { if (added === a) setAdded(null) }, SHOW_MS)
    return () => window.clearTimeout(t)
  }, [a, paused])
  return (
    <OverlayPortal>
      <div className="sr-only" role="status" aria-live="polite">{a ? noticeText(a) : said}</div>
      {a && (
        // Pausing the fade on hover and focus (WCAG 2.2.1); the live region above says it.
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions
        <div
          data-testid="sidebar-added-notice"
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          // Note 54: on a phone it sits above the bottom bar and the safe area.
          // Note 85: and always above the chat composer.
          style={{ bottom }}
          className="fixed left-1/2 z-[90] flex max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-xl border border-border bg-bg-elevated py-1.5 pl-3 pr-1.5 text-[13px] text-text shadow-xl"
        >
          <PanelLeft size={14} aria-hidden="true" className="shrink-0 text-muted" />
          <span className="min-w-0 truncate">{noticeText(a)}</span>
          <span aria-hidden="true" className="text-muted">·</span>
          <Btn onClick={() => undoSidebarAdd()}>{i18nT('nav.layout_undo')}</Btn>
        </div>
      )}
    </OverlayPortal>
  )
}

/** The menu entry, drawn with the hosting menu's own item primitive. */
export function AddToSidebarItem({ id, label, Item }: {
  id: string
  label: string
  Item: React.ComponentType<{ onSelect?: (e: Event) => void; disabled?: boolean; children?: React.ReactNode; 'data-testid'?: string }>
}) {
  const inSidebar = useInSidebar(id)
  return (
    <Item data-testid="add-to-sidebar" disabled={inSidebar} onSelect={() => { addToSidebar(id, label) }}>
      <PanelLeft size={13} className="shrink-0 text-muted" />
      <span className="flex min-w-0 flex-col">
        <span>{i18nT('nav.add_to_sidebar')}</span>
        {inSidebar && <span className="text-[11px] text-muted">{i18nT('nav.already_in_sidebar')}</span>}
      </span>
    </Item>
  )
}
