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

import { OverlayPortal } from '../../components/overlayRoot'
import { i18nT } from '../../i18n/t'
import { MATE_PIN_PREFIX, readRailLayout, useRailLayout, type RailLayout } from '../../lib/railLayout'
import { readEditOption } from '../../lib/editOption'
import { announceLayout, isLayoutEditing, moveItem, readShellPlacement } from '../../lib/shellLayout'
import { noteMoved, restoreLayout, snapshotLayout, type LayoutSnapshot } from './dragOnlyEdit'
import { readSidebarGroups, spotOf } from './keyboardMove'
import { groupOf } from '../../lib/barGroups'
import { moveToSection, readSidebarRows } from '../../lib/sidebarGrid'
import { UndoSnackbar, hideUndo, showUndo } from './undoSnackbar'


/** Whether `id` is a row of the sidebar now. */
const listed = (layout: RailLayout, id: string) => !layout.hidden.includes(id) && layout.groups.some(g => g.items.includes(id))
/** Checkpoint 120: a starred Bot shows in the sidebar under the Bots row
 *  (production's starred list) whenever that row is in the sidebar. */
const starredShown = (layout: RailLayout) => listed(layout, 'members')
export const isInSidebar = (id: string) => listed(readRailLayout(), id)
/** Checkpoint 120: whether `id` shows in the sidebar in any way: its own row,
 *  or, for a starred Bot, the starred list under Bots. */
export function isShownInSidebar(id: string, starred = false): boolean {
  const layout = readRailLayout()
  return listed(layout, id) || (starred && id.startsWith(MATE_PIN_PREFIX) && starredShown(layout))
}
export function useInSidebar(id: string, starred = false): boolean {
  const layout = useRailLayout()
  return listed(layout, id) || (starred && id.startsWith(MATE_PIN_PREFIX) && starredShown(layout))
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
  // Note 104: the one Undo message for the window (undoSnackbar.tsx).
  if (next) showUndo({ text: noticeText(next), undo: () => { undoSidebarAdd() }, onGone: () => { if (added === next) setAdded(null) } })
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
  // Checkpoint 123 (cp122 test): the item joins its group's end in the rows
  // too. With rows stored and none for it, it was drawn at the column's
  // bottom while listed in the main list, and jumped once a section was made.
  const into = readRailLayout().groups.find(g => g.items.includes(id))
  if (into && Object.keys(readSidebarRows()).length) moveToSection(readSidebarGroups(), id, into.id)
  setAdded({ label, before, at: Date.now(), moved: fromBar })
  return true
}

/** Undo the last add: the layout as it was before it. */
export function undoSidebarAdd(): boolean {
  if (!added) return false
  restoreLayout(added.before)
  const { label, kind } = added
  setAdded(null)
  hideUndo()
  announce(i18nT(kind === 'moved' || kind === 'removed' ? 'nav.sidebar_change_undone' : 'nav.added_to_sidebar_undone', { item: label }))
  return true
}

let announce = (_: string) => {}

/** The message and its Undo (now the shared snackbar, notes 104-106), and
 *  the line read out after Undo. Render once in the shell. */
export function SidebarAddedNotice() {
  const [said, setSaid] = useState('')
  useEffect(() => {
    announce = setSaid
    return () => { announce = () => {} }
  }, [])
  return (
    <>
      <UndoSnackbar />
      <OverlayPortal><div className="sr-only" role="status" aria-live="polite">{said}</div></OverlayPortal>
    </>
  )
}

/** The menu entry, drawn with the hosting menu's own item primitive. */
export function AddToSidebarItem({ id, label, Item, starred = false }: {
  id: string
  label: string
  Item: React.ComponentType<{ onSelect?: (e: Event) => void; disabled?: boolean; children?: React.ReactNode; 'data-testid'?: string }>
  /** Checkpoint 120: a starred Bot, which already shows under Bots. */
  starred?: boolean
}) {
  const inSidebar = useInSidebar(id, starred)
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
