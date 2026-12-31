import { useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, FolderInput, FolderPlus, Pencil, PinOff, Plus, RotateCcw, Settings2, Trash2 } from 'lucide-react'

import {
  ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger,
} from '../../components/ui/context-menu'
import { i18nT } from '../../i18n/t'
import { fitsSection, isEntityPin, isUserSection, type RailGroup } from '../../lib/railLayout'
import { canRemove, useLayoutEditing } from '../../lib/shellLayout'
import { openAddWindow } from '../layout/addDialog'
import { canStepSection, deleteSection, moveItemToSection, newSection, renameSection, stepSection } from './sections'
import { canLightStep, canMoveToSectionEnd, lightStep, moveToSectionEnd } from '../../lib/sidebarGrid'
import { snapshotLayout } from '../layout/dragOnlyEdit'
import { noteSidebarChange } from '../layout/addToSidebar'
import { APPS_FOLD_LIMIT, canFold, setAppsExpanded } from './sectionFold'

/** What the menu and the modal need to draw a row they do not render themselves. */
export interface RailItemMeta { label: string; icon: ReactNode }

/** Shipped titles, by group id. A user-set `title` wins over these. */
export function groupTitle(g: RailGroup): string {
  if (g.title) return g.title
  if (g.id === 'workspace') return i18nT('nav.rail_group_workspace')
  if (g.id === 'apps') return i18nT('app.apps')
  return i18nT('nav.rail_new_group')
}

/** The id of the rail row a right-click landed on, or null for empty rail space. */
function railItemAt(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null
  return target.closest('[data-rail-item]')?.getAttribute('data-rail-item') ?? null
}
/** Checkpoint 114: the user section whose title a right-click landed on. */
function sectionAt(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null
  return target.closest('[data-rail-section]')?.getAttribute('data-rail-section') ?? null
}

/**
 * Right-click menu over the whole layout region. One menu, not one per row:
 * the right-click records which row it landed on, so the same trigger serves a
 * row (Rename, Unpin, Move up / Move down) and empty sidebar space. Every
 * form ends with "Edit layout…", so the editor is always one right-click away,
 * even in an emptied sidebar. Radix supplies the keyboard form (Shift+F10 /
 * the Menu key) on a focused row. Round 1: no user sections, so no group items.
 */
export function RailContextMenu({ groups, onUnpin, onCustomize, onRename, onResetName, isRenamed, labelOf, children }: {
  groups: readonly RailGroup[]
  /** A row's name, for the "moved · Undo" message (note 65). */
  labelOf: (id: string) => string
  onUnpin: (id: string) => void
  onCustomize: () => void
  /** Start renaming a row on the rail (its name elsewhere is untouched). */
  onRename: (id: string) => void
  onResetName: (id: string) => void
  isRenamed: (id: string) => boolean
  children: ReactNode
}) {
  const [target, setTarget] = useState<string | null>(null)
  const [section, setSection] = useState<string | null>(null)
  const editing = useLayoutEditing()
  // Rename opens a field that takes focus; the menu must not take it back on close.
  const keepFocus = useRef(false)
  const from = target ? groups.find(g => g.items.includes(target)) : undefined
  // Checkpoint 70 (note 65): every move or removal here says so, with Undo.
  const withUndo = (id: string, kind: 'moved' | 'removed', run: () => boolean | void) => {
    const label = labelOf(id)
    const before = snapshotLayout()
    // shortcut: an installed app's pin lives in the Library, which the
    // snapshot does not hold, so Undo after removing one may not bring it back.
    if (run() !== false) noteSidebarChange(label, before, kind)
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div onContextMenuCapture={e => { setTarget(railItemAt(e.target)); setSection(sectionAt(e.target)) }} className="contents">{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={e => { if (keepFocus.current) { keepFocus.current = false; e.preventDefault() } }}>
        {target && from && (
          <>
            {/* Checkpoint 114: built-in parts keep their names; only a pinned
                session or bot gets a sidebar name of its own. */}
            {isEntityPin(target) && <ContextMenuItem onSelect={() => { keepFocus.current = true; onRename(target) }}><Pencil size={14} />{i18nT('nav.rail_rename')}</ContextMenuItem>}
            {isRenamed(target) && (
              <ContextMenuItem onSelect={() => onResetName(target)}><RotateCcw size={14} />{i18nT('nav.rail_reset_name')}</ContextMenuItem>
            )}
            {/* "You" can move but is never removed. */}
            {canRemove(target) && (
              <ContextMenuItem onSelect={() => withUndo(target, 'removed', () => onUnpin(target))}><PinOff size={14} />{i18nT('nav.rail_unpin')}</ContextMenuItem>
            )}
            {/* Reorder without opening Edit layout, as a list (checkpoint 70,
                note 64): one step, or to the top or bottom of its section.
                Hidden where the row cannot go; You and Terminal never move. */}
            {canMoveToSectionEnd(groups, target, 'top') && (
              <ContextMenuItem onSelect={() => withUndo(target, 'moved', () => moveToSectionEnd(groups, target, 'top'))}><ArrowUpToLine size={14} />{i18nT('nav.rail_move_section_top')}</ContextMenuItem>
            )}
            {canLightStep(groups, target, -1) && (
              <ContextMenuItem onSelect={() => withUndo(target, 'moved', () => lightStep(groups, target, -1))}><ArrowUp size={14} />{i18nT('nav.rail_move_up')}</ContextMenuItem>
            )}
            {canLightStep(groups, target, 1) && (
              <ContextMenuItem onSelect={() => withUndo(target, 'moved', () => lightStep(groups, target, 1))}><ArrowDown size={14} />{i18nT('nav.rail_move_down')}</ContextMenuItem>
            )}
            {canMoveToSectionEnd(groups, target, 'bottom') && (
              <ContextMenuItem onSelect={() => withUndo(target, 'moved', () => {
                // Checkpoint 80 (note 180): the bottom of a folded Apps section
                // is past the fold, so it unfolds and the row stays in view.
                const apps = groups.find(g => g.id === 'apps')
                if (apps?.items.includes(target) && canFold(apps.items.length, APPS_FOLD_LIMIT)) setAppsExpanded(true)
                return moveToSectionEnd(groups, target, 'bottom')
              })}><ArrowDownToLine size={14} />{i18nT('nav.rail_move_section_bottom')}</ContextMenuItem>
            )}
            {/* Checkpoint 114: a pinned session or bot moves between sections. */}
            {fitsSection(target) && <SectionMoves id={target} groups={groups} />}
            <ContextMenuSeparator />
          </>
        )}
        {!target && section && (
          <>
            <ContextMenuItem onSelect={() => renameSection(section)}><Pencil size={14} />{i18nT('nav.rail_rename_section')}</ContextMenuItem>
            {canStepSection(section, -1) && <ContextMenuItem onSelect={() => stepSection(section, -1)}><ArrowUp size={14} />{i18nT('nav.layout_menu_move_up')}</ContextMenuItem>}
            {canStepSection(section, 1) && <ContextMenuItem onSelect={() => stepSection(section, 1)}><ArrowDown size={14} />{i18nT('nav.layout_menu_move_down')}</ContextMenuItem>}
            <ContextMenuItem onSelect={() => deleteSection(section)}><Trash2 size={14} />{i18nT('nav.rail_delete_section')}</ContextMenuItem>
            <ContextMenuSeparator />
          </>
        )}
        <ContextMenuItem onSelect={() => newSection()}><FolderPlus size={14} />{i18nT('nav.rail_new_group')}</ContextMenuItem>
        {/* Checkpoint 114 (add-window-research.md 4c): add from the sidebar itself. */}
        {!editing && <ContextMenuItem onSelect={() => openAddWindow('sidebar')}><Plus size={14} />{i18nT('nav.layout_add_item_menu')}</ContextMenuItem>}
        {!editing && <ContextMenuItem onSelect={onCustomize}><Settings2 size={14} />{i18nT('nav.rail_customize')}</ContextMenuItem>}
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** Checkpoint 114: "Move to <section>" for each other section, "Move to main
 *  list" when in one, and "Move to new section". One section at a time. */
function SectionMoves({ id, groups }: { id: string; groups: readonly RailGroup[] }) {
  const sections = groups.filter(g => isUserSection(g.id))
  const inSection = sections.find(g => g.items.includes(id))
  return (
    <>
      <ContextMenuSeparator />
      {sections.filter(g => g !== inSection).map(g => (
        <ContextMenuItem key={g.id} onSelect={() => moveItemToSection(id, g.id)}><FolderInput size={14} />{i18nT('nav.rail_move_to_section', { name: groupTitle(g) })}</ContextMenuItem>
      ))}
      {inSection && <ContextMenuItem onSelect={() => moveItemToSection(id, null)}><FolderInput size={14} />{i18nT('nav.rail_move_to_main')}</ContextMenuItem>}
      <ContextMenuItem onSelect={() => newSection(id)}><FolderPlus size={14} />{i18nT('nav.rail_move_to_new_section')}</ContextMenuItem>
    </>
  )
}
