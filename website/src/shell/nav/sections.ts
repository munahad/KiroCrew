/**
 * Checkpoint 114 (Muna, docs/sidebar-sections-research.md,
 * sidebar-sections-contents-research.md): sections the user makes in the
 * sidebar. New section, Rename section, Delete section. A section holds
 * pinned sessions and pinned bots only (lib/railLayout.ts fitsSection);
 * built-in pages stay in the main list. One item sits in one section at a
 * time. Deleting a section keeps its items in the sidebar and shows Undo (no
 * confirm window). The shipped parts (the main list, Apps) cannot be renamed.
 *
 * The sidebar (railGroups.tsx) owns the name field, so New section and
 * Rename section ask it by event; moves and deletes act on the stores here.
 */
import { i18nT } from '../../i18n/t'
import { APPS_GROUP_ID, addSection, commitRail, isEntityPin, isUserSection, removeGroup, renameGroup, type RailGroup } from '../../lib/railLayout'
import { announceLayout, isLayoutEditing } from '../../lib/shellLayout'
import { canMoveSection, moveSection, moveToSection, packToGroups, placeSectionTitle } from '../../lib/sidebarGrid'
import { readSidebarGroups } from '../layout/keyboardMove'
import { restoreLayout, snapshotLayout } from '../layout/dragOnlyEdit'
import { showUndo } from '../layout/undoSnackbar'
import { groupTitle } from './railCustomize'

export const SECTION_RENAME_EVENT = 'mc:section-rename'

/** The user's own sections, top to bottom as the sidebar lists them. */
export function userSections(groups: readonly RailGroup[] = readSidebarGroups()): RailGroup[] {
  return groups.filter(g => isUserSection(g.id))
}
/** The section `id` sits in now, if any. */
export function sectionOf(id: string, groups: readonly RailGroup[] = readSidebarGroups()): RailGroup | null {
  return userSections(groups).find(g => g.items.includes(id)) ?? null
}

/** Make a new section (with `item` in it, when given) and open its name field. */
export function newSection(item?: string): void {
  const groups = readSidebarGroups()
  const { groups: next, groupId } = addSection(groups)
  commitRail(next)
  placeSectionTitle(next, groupId)
  // The sidebar's own groups catch up on its next draw; use the new ones now.
  if (item) moveToSection(next, item, groupId)
  openNameField(groupId, true)
}

export function renameSection(groupId: string): void {
  openNameField(groupId, false)
}

/** The name field needs the full-width sidebar: an icon strip opens first
 *  (my choice, no source). It opens on the next draw, once the sidebar holds
 *  the section. */
function openNameField(id: string, fresh: boolean): void {
  window.dispatchEvent(new CustomEvent<boolean>('mc:nav-set-collapsed', { detail: false }))
  window.setTimeout(() => window.dispatchEvent(new CustomEvent(SECTION_RENAME_EVENT, { detail: { id, fresh } })), 120)
}

/** Delete a section; its items stay in the sidebar, in the list above it. With
 *  `quiet`, no Undo message (a new section left without a name). */
export function deleteSection(groupId: string, quiet = false): void {
  const groups = readSidebarGroups()
  const g = groups.find(x => x.id === groupId)
  if (!g || !isUserSection(groupId)) return
  const before = snapshotLayout()
  const name = groupTitle(g)
  // Checkpoint 122: its apps go back to Apps, its sessions and bots to the
  // list above it; the rows are rewritten from the groups (packToGroups).
  const apps = groups.find(x => x.id === APPS_GROUP_ID)
  const keep = apps ? g.items.filter(id => !isEntityPin(id)) : []
  const rest = removeGroup(groups.map(x => (x.id === groupId ? { ...x, items: x.items.filter(id => !keep.includes(id)) } : x)), groupId)
  packToGroups(rest.map(x => (x.id === APPS_GROUP_ID ? { ...x, items: [...x.items, ...keep] } : x)))
  if (quiet) return
  const text = i18nT('nav.rail_section_deleted', { name })
  announceLayout(text)
  showUndo({ text, undo: () => restoreLayout(before) })
}

/** Checkpoint 120: whether a section can move up (-1) or down (+1). */
export const canStepSection = (groupId: string, delta: -1 | 1) => canMoveSection(readSidebarGroups(), groupId, delta)
/** Checkpoint 120: move a section, its items with it. Edit mode's Undo
 *  records it as any change; outside it, a message with Undo. */
export function stepSection(groupId: string, delta: -1 | 1): void {
  const groups = readSidebarGroups()
  const g = groups.find(x => x.id === groupId)
  if (!g) return
  const before = snapshotLayout()
  if (!moveSection(groups, groupId, delta)) return
  const text = i18nT(delta < 0 ? 'nav.layout_moved_up' : 'nav.layout_moved_down', { item: groupTitle(g) })
  announceLayout(text)
  if (!isLayoutEditing()) showUndo({ text, undo: () => restoreLayout(before) })
}

/** Move a pinned session or bot into a section, or back to the main list (null). */
export function moveItemToSection(id: string, sectionId: string | null): void {
  moveToSection(readSidebarGroups(), id, sectionId)
}

/* ── Checkpoint 121 (Muna): one menu for every section heading ──
   The user's own sections and the Apps heading. Apps can be renamed now
   (owner pick); an empty name goes back to "Apps", and Reset name shows once
   it was changed. Apps has no Delete. Bots and other built-in parts keep
   their names. Every place a section's menu opens (its ⋯ in normal view and
   in edit mode, a right-click on its heading, Shift+F10) lists the same rows,
   in this order. */
export const isSectionHead = (groupId: string) => isUserSection(groupId) || groupId === APPS_GROUP_ID
export type SectionActionKind = 'rename' | 'reset' | 'up' | 'down' | 'delete'
export interface SectionAction { key: SectionActionKind; label: string; run: () => void }
export function sectionActions(groupId: string): SectionAction[] {
  if (!isSectionHead(groupId)) return []
  const g = readSidebarGroups().find(x => x.id === groupId)
  const out: SectionAction[] = [{ key: 'rename', label: i18nT('nav.rail_rename_section'), run: () => renameSection(groupId) }]
  if (groupId === APPS_GROUP_ID && g?.title) out.push({ key: 'reset', label: i18nT('nav.rail_reset_name'), run: () => resetSectionName(groupId) })
  if (canStepSection(groupId, -1)) out.push({ key: 'up', label: i18nT('nav.layout_menu_move_up'), run: () => stepSection(groupId, -1) })
  if (canStepSection(groupId, 1)) out.push({ key: 'down', label: i18nT('nav.layout_menu_move_down'), run: () => stepSection(groupId, 1) })
  if (isUserSection(groupId)) out.push({ key: 'delete', label: i18nT('nav.rail_delete_section'), run: () => deleteSection(groupId) })
  return out
}
/** The heading's shipped name back (Apps). */
export function resetSectionName(groupId: string): void {
  commitRail(renameGroup(readSidebarGroups(), groupId, ''))
}
