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
import { addSection, commitRail, isUserSection, removeGroup, type RailGroup } from '../../lib/railLayout'
import { announceLayout, isLayoutEditing } from '../../lib/shellLayout'
import { canMoveSection, moveSection, moveToSection, placeSectionTitle } from '../../lib/sidebarGrid'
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
  commitRail(removeGroup(groups, groupId))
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
