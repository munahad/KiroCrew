/**
 * Edit layout, option 4: on the window, with a bottom toolbar (design
 * exploration, checkpoint 86).
 *
 * Everything option 1 does on the window stays (drag, the step arrows, each
 * item's "⋯" with Remove, each area's "+", keyboard pick-up): only option 1's
 * hint bar ("Drag items to move them…", Reset to default, Done) is replaced
 * by this toolbar, left to right:
 *
 *   Add (+) · Remove (trash) · Choose template ▾ | Undo · Redo   Cancel · Save ▾
 *
 * - Add opens the same grouped list as the areas' "+" (areaAdd.tsx), upward,
 *   and puts the item at the end of the sidebar.
 * - Remove is a drop target for a dragged item (both drag systems) and, with
 *   an item selected (the last one clicked or focused), removes it on click.
 * - Choose template: Simplest, Developer classic, each saved template by
 *   name, then Reset to default. A pick changes the window at once.
 * - Undo and Redo step through whole-layout snapshots of this edit session,
 *   so every kind of change undoes the same way. Greyed out, never hidden,
 *   when there is nothing to undo or redo. Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z.
 * - Cancel: with changes, asks first (Discard changes / Keep editing) and
 *   puts the layout back as it was when editing began; with none, just
 *   leaves. Escape does the same.
 * - Save leaves edit mode keeping the layout. Its menu adds Save as
 *   template, which asks for a name; the template then shows in Choose
 *   template. Saved templates are kept in this browser.
 *
 * The Gmail-style Undo message (undoSnackbar.tsx look) still shows after a
 * removal, so the two Undo paths can be compared.
 *
 * Accessibility: role="toolbar" named "Edit layout", one Tab stop, arrow keys
 * (and Home, End) move between its controls (W3C APG toolbar). Icon buttons
 * have names, and their hover and focus labels show their keys.
 *
 * Keyboard help is a prototype-band switch (lib/editOption.ts KbdHelp).
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Check, ChevronDown, CircleHelp, GripVertical, Keyboard, Plus, Redo2, Trash2, Undo2 } from 'lucide-react'

import { Btn } from '../../components/ui'
import Modal from '../../components/Modal'
import { OverlayPortal } from '../../components/overlayRoot'
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu'
import { i18nT } from '../../i18n/t'
import { useRailWidth } from '../../hooks/useRailWidth'
import { IS_MAC } from '../../hooks/useKeyboardShortcuts'
import { useEditOption, useKbdHelp, useTemplateSet, type TemplateSet } from '../../lib/editOption'
import { clearBarStyles, setBarStyle } from '../../lib/barGrid'
import { clearSidebarRows } from '../../lib/sidebarGrid'
import { placeInGroup } from '../../lib/barGroups'
import { DEMO_APP_IDS, writeRailLayout } from '../../lib/railLayout'
import {
  FOCUS_ITEM, HISTORY_ITEM, LOGO_ITEM, MENU_APPS, MENU_AUTOMATIONS, MENU_TOOLS, PROFILE_ITEM, REMOTE_ITEM, STATUS_ITEM, TERMINAL_ITEM,
  CREW_BOARD_ITEM, FEEDBACK_ITEM, LAYOUT_RESET_EVENT, NOTIFY_ITEM, setFrameStyle, SEARCH_ITEM, SHELL_ITEM_MIME, announceLayout, canRemove, moveItem, readChromeDrag, resetShellLayout, setLayoutEditing,
  escapeOwnedByOverlay, useChromeDrag, useLayoutAnnouncement,
} from '../../lib/shellLayout'
import { safeGetItem, safeRemoveItem, safeSetItem } from '../../utils/safeStorage'
import {
  LAYOUT_STORE_EVENTS, UNDO_EVENT, clearRemovedStack, hideFromCanvas, layoutItemLabel, readRemovedStack, restoreLayout, snapshotLayout,
  useDragOnlyEditing, type LayoutSnapshot,
} from './dragOnlyEdit'
import { AddList } from './areaAdd'
import { AddDialog, lastAddZone } from './addDialog'
import { STATUS_BAR_EDIT_HEIGHT } from '../statusbar/shellStatusBar'
import { PICKED_EVENT, PICKED_KEY, allInZone } from './pickedTemplate'
import { moveInto, readHeldItem, useHeldItem } from './keyboardMove'
import { useNativeDragging } from './layoutZones'
import { SNACKBAR_ACTION_CLS, SNACKBAR_CLS, SnackbarSpot, hideUndo } from './undoSnackbar'
import './toolbarEdit.css'

/** Where 1b's Add can put an item. A hidden bar comes back when it gets
 *  one. Checkpoint 98: the choice starts on the bar an "All in" template is
 *  named for (pickedTemplate.ts), else on the sidebar. */
const ADD_ZONES = ['top', 'sidebar', 'bottom'] as const

const same = (a: LayoutSnapshot, b: LayoutSnapshot) => a.length === b.length && a.every((v, i) => v === b[i])

/* ── Templates ── */

/** Every layout store back to the shipped one (option 1's Reset). */
function resetAll(): void {
  resetShellLayout(); clearBarStyles(); clearSidebarRows()
}

/** Molly's table (2026-12-18), where the prototype has the item; the
 *  prototype wins where they differ. "Developer classic (current)" is the
 *  shipped layout. Simplest hides Sessions, Schedules and Run a command
 *  (the search field), and moves Notifications to the sidebar's foot,
 *  between the terminal and You. Bots, Artifacts, Discover and the apps
 *  under it keep their order, so Discover's "Left 5th" closes up to 3rd.
 *  Not in the table, so kept: Back and forward, the Crews switcher, status,
 *  focus mode, Library and the pinned sample apps. Phone and Customize are
 *  already in the You menu in the prototype ("Hide (settings)"). */
/** What the shipped layout puts in the sidebar, top to bottom (pages, the
 *  Apps group, the terminal, You), and in the top bar. */
const SHIPPED_BARS = [LOGO_ITEM, HISTORY_ITEM, REMOTE_ITEM, SEARCH_ITEM, FOCUS_ITEM, STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM]

/** Checkpoint 114 (docs/template-count-research.md): five templates, in
 *  this order. Developer classic (the same layout as Reset to default) and
 *  the two First experience templates left the menu. The order (pairs
 *  together, quietest last) has no source. */
const BUILTIN_TEMPLATES: readonly { key: string; nameKey: string; apply: () => void }[] = [
  {
    key: 'simplest', nameKey: 'nav.layout_tb_tpl_simplest', apply: () => {
      resetAll()
      moveItem('chat', null)
      moveItem('schedule', null)
      moveItem(SEARCH_ITEM, null)
      moveItem(NOTIFY_ITEM, 'sidebar')
      // Checkpoint 97: Muna's frame edits live here now, not in Default: the
      // You menu with Customize, Connect your phone, Send feedback (for the
      // Request a Feature pill), Star us, Discord, Switch remote and Sign out.
      setFrameStyle('menu')
      // Checkpoint 120: the You menu holds Send feedback, so no pill too.
      moveItem(FEEDBACK_ITEM, null)
    },
  },
  // Checkpoint 100 (Muna, docs/compact-template-spec.md): one top bar, no
  // sidebar or bottom bar. Main pages as icons; group menus for Automations,
  // Apps and Tools; search in the middle; You (Muna's menu frame) at the end.
  {
    key: 'compact', nameKey: 'nav.layout_tb_tpl_compact', apply: () => {
      resetAll()
      setFrameStyle('menu')
      // Checkpoint 120: the You menu holds Send feedback, so no pill too.
      moveItem(FEEDBACK_ITEM, null)
      // Not drawn: the group menus hold them.
      for (const id of ['schedule', 'apps', 'apps-library', ...DEMO_APP_IDS, TERMINAL_ITEM, FOCUS_ITEM]) moveItem(id, null)
      const left = [LOGO_ITEM, REMOTE_ITEM, HISTORY_ITEM, 'chat', 'members', 'artifacts', MENU_AUTOMATIONS, MENU_APPS]
      left.forEach((id, i) => placeInGroup('top', id, 'left', i))
      placeInGroup('top', SEARCH_ITEM, 'center', 0)
      ;[MENU_TOOLS, STATUS_ITEM, NOTIFY_ITEM, PROFILE_ITEM].forEach((id, i) => placeInGroup('top', id, 'right', i))
      // Checkpoint 114: an item keeps its words when it joins a bar, so the
      // template asks for icons itself (the bar's own setting).
      setBarStyle('top', 'icon')
    },
  },
  // Checkpoint 87. The shipped layout's items, all moved to one place, icons
  // only so a full top bar fits at 1440px; what does not fit goes to More.
  // Checkpoint 114 (template-count-research.md, section 6): left = logo and
  // where you go, center = search, right = tools, status and account.
  {
    key: 'all-top', nameKey: 'nav.layout_tb_tpl_all_top', apply: () => {
      resetAll()
      ALL_TOP_LEFT.forEach((id, i) => placeInGroup('top', id, 'left', i))
      placeInGroup('top', SEARCH_ITEM, 'center', 0)
      ALL_TOP_RIGHT.forEach((id, i) => placeInGroup('top', id, 'right', i))
      setBarStyle('top', 'icon')
    },
  },
  {
    key: 'all-side', nameKey: 'nav.layout_tb_tpl_all_side', apply: () => {
      resetAll()
      for (const id of SHIPPED_BARS) moveItem(id, 'sidebar')
    },
  },
  // Checkpoint 94 (Muna): only the chat shows. Every item is in the sidebar,
  // as in All in sidebar, but outside edit mode the sidebar is closed behind
  // the Crew logo at the top left (chatFocused.tsx).
  {
    key: 'chat', nameKey: 'nav.layout_tb_tpl_chat', apply: () => {
      resetAll()
      for (const id of SHIPPED_BARS) moveItem(id, 'sidebar')
    },
  },
]
/** All in top bar's sides (template-count-research.md, section 6 table). */
const ALL_TOP_LEFT = [LOGO_ITEM, REMOTE_ITEM, HISTORY_ITEM, 'chat', 'members', 'schedule', 'artifacts', 'apps', 'apps-library', ...DEMO_APP_IDS]
const ALL_TOP_RIGHT = [TERMINAL_ITEM, FOCUS_ITEM, STATUS_ITEM, FEEDBACK_ITEM, NOTIFY_ITEM, PROFILE_ITEM]

/* ── Checkpoint 124 (Muna): Persona based templates ──
   From Molly's notes (docs/persona-templates-notes-2026-12-30.md, section 1).
   Each keeps production's top bar and frame and changes the sidebar: which
   pages lead, which apps are pinned, whether Terminal shows. Apps that do not
   exist in the prototype yet (PR view, on-call, code reviewer, project
   tracking) are left out (Muna's pick). Items each template leaves out are
   hidden, so Add offers them. Placement sources are in the code comments
   and the checkpoint report (M = Molly's notes, mine = no source). */
const BUILTIN_PAGES = ['chat', 'members', 'schedule', 'artifacts'] as const
const ALL_APPS = ['apps', 'apps-library', ...DEMO_APP_IDS, 'demo-app:design-critique', 'demo-app:dev-fleet', CREW_BOARD_ITEM]
function persona(main: readonly string[], apps: readonly string[], terminal: boolean): void {
  resetAll()
  const shown = new Set([...main, ...apps])
  writeRailLayout({
    version: 1,
    groups: [{ id: 'workspace', items: [...main] }, { id: 'apps', items: [...apps] }],
    hidden: [...BUILTIN_PAGES, ...ALL_APPS].filter(id => !shown.has(id)),
  })
  if (!terminal) moveItem(TERMINAL_ITEM, null)
}
const PERSONA_TEMPLATES: readonly { key: string; nameKey: string; apply: () => void }[] = [
  // Developer: sessions first (M "many tasks at once"); the agent-work view
  // (M) is Crew Board here (mine: closest existing view); Dev Fleet (mine).
  { key: 'p-dev', nameKey: 'nav.layout_tb_tpl_developer', apply: () => persona(['chat', CREW_BOARD_ITEM, 'members', 'artifacts', 'schedule'], ['apps', 'apps-library', 'demo-app:dev-fleet'], true) },
  // Software manager: Schedule first (M "care more about schedules"), Crew
  // Board as the team view (M dashboards; mine: Crew Board), files last (M
  // "medium to low"); Standup Bot and Release Notes as report apps (mine);
  // no Terminal (mine).
  { key: 'p-mgr', nameKey: 'nav.layout_tb_tpl_manager', apply: () => persona(['schedule', CREW_BOARD_ITEM, 'chat', 'members', 'artifacts'], ['demo-app:standup-bot', 'demo-app:release-notes', 'apps', 'apps-library'], false) },
  // Designer: files key (M; mine: Artifacts as files) right after Sessions;
  // Design Critique pinned first (M); no Terminal (Molly's personas doc, Maya
  // "would never open a terminal").
  { key: 'p-design', nameKey: 'nav.layout_tb_tpl_designer', apply: () => persona(['chat', 'artifacts', 'members', 'schedule'], ['demo-app:design-critique', 'apps', 'apps-library'], false) },
  // PM: files key (M; mine: Artifacts first), sessions and bots next, Schedule
  // (mine); Release Notes for writing (mine); no Terminal (Molly's personas
  // doc, Lee and Bea). Name "PM" for now (Muna).
  { key: 'p-pm', nameKey: 'nav.layout_tb_tpl_pm', apply: () => persona(['artifacts', 'chat', 'members', 'schedule'], ['demo-app:release-notes', 'apps', 'apps-library'], false) },
]
/** The Layout menu's templates for a template set (1c's band switch). */
export const templatesFor = (set: TemplateSet) => (set === 'persona' ? PERSONA_TEMPLATES : BUILTIN_TEMPLATES)

interface SavedTemplate { name: string; layout: LayoutSnapshot }
const TEMPLATES_KEY = 'mc-layout-templates'
function readSavedTemplates(): SavedTemplate[] {
  try {
    const v = JSON.parse(safeGetItem(TEMPLATES_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((t): t is SavedTemplate => !!t && typeof t.name === 'string' && Array.isArray(t.layout)) : []
  } catch {
    return []
  }
}
const writeSavedTemplates = (list: SavedTemplate[]) => safeSetItem(TEMPLATES_KEY, JSON.stringify(list))

/* ── The picked template (checkpoint 93) ──
   The template button shows the last picked template's name, and the menu
   checks it. The layout as it stood just after the pick is kept with it, so
   a later change shows as "<name> (edited)". Nothing picked yet: "Choose
   template". Reset to default is the Developer classic layout, so it shows
   that name. Kept in this browser; shared by 1a, 1b and 1c. */
interface PickedTemplate { name: string; layout: LayoutSnapshot | null }
export function readPickedTemplate(): PickedTemplate | null {
  try {
    const v = JSON.parse(safeGetItem(PICKED_KEY) ?? 'null') as PickedTemplate | null
    return v && typeof v.name === 'string' ? v : null
  } catch {
    return null
  }
}
export function writePickedTemplate(v: PickedTemplate | null): void {
  if (v) safeSetItem(PICKED_KEY, JSON.stringify(v)); else safeRemoveItem(PICKED_KEY)
  window.dispatchEvent(new Event(PICKED_EVENT))
}
/** How long after a pick the layout is read as the template's own: the
 *  sidebar writes its rows just after the stores change. */
const PICK_SETTLE_MS = 400
/** Note `name` as picked; its layout is read once the stores settle. */
function notePicked(name: string): void {
  writePickedTemplate({ name, layout: null })
  window.setTimeout(() => {
    if (readPickedTemplate()?.name === name) writePickedTemplate({ name, layout: snapshotLayout() })
  }, PICK_SETTLE_MS)
}

/** The picked template's name and whether the layout changed since. */
function usePickedTemplate(): { name: string | null; edited: boolean } {
  const [, bump] = useState(0)
  useEffect(() => {
    const sync = () => bump(x => x + 1)
    const events = [PICKED_EVENT, ...LAYOUT_STORE_EVENTS]
    for (const e of events) window.addEventListener(e, sync)
    return () => { for (const e of events) window.removeEventListener(e, sync) }
  }, [])
  const p = readPickedTemplate()
  if (!p) return { name: null, edited: false }
  return { name: p.name, edited: p.layout !== null && !same(snapshotLayout(), p.layout) }
}

/** Checkpoint 93: which areas the picked template empties for good, so
 *  edit mode hides them too (1a, 1b, 1c). All in top bar: the sidebar.
 *  All in sidebar: the top and bottom bars. Only while the area is still
 *  empty: an item moved back (Add, or ⋯ > Move to) brings it back. */
export function usePickedTemplateHides(): { sidebar: boolean; bars: boolean; bottom: boolean; chatFocused: boolean } {
  const { name } = usePickedTemplate()
  const chat = name === i18nT('nav.layout_tb_tpl_chat')
  // Checkpoint 100: Compact is a top bar only too.
  const allTop = name === i18nT('nav.layout_tb_tpl_all_top') || name === i18nT('nav.layout_tb_tpl_compact')
  // Checkpoint 102: the First experience templates are sidebar only too.
  const bars = chat || name === i18nT('nav.layout_tb_tpl_all_side') || name === i18nT('nav.layout_tb_tpl_first_sessions') || name === i18nT('nav.layout_tb_tpl_first_bots')
  // Checkpoint 94: All in top bar is the top bar only, so no bottom bar either.
  return { sidebar: allTop, bars, bottom: bars || allTop, chatFocused: chat }
}

/** The button's words: "Choose template", "Simplest", "Simplest (edited)". */
function TemplateButtonLabel({ prefixed = false }: { prefixed?: boolean }) {
  const { name, edited } = usePickedTemplate()
  // 1a and 1b (checkpoint 115: as at checkpoint 113): Choose template, the name, or the name (edited).
  if (!prefixed) {
    if (!name) return <>{i18nT('nav.layout_tb_template')}</>
    return <>{edited ? i18nT('nav.layout_tb_tpl_edited', { name }) : name}</>
  }
  // Checkpoint 114: "Layout: Simplest" (Cameron's mockup). Nothing picked yet: the default.
  const shown = name ?? i18nT(RESET_NAME_KEY)
  return <>{i18nT('nav.layout_tb_layout_btn', { name: edited ? i18nT('nav.layout_tb_tpl_edited', { name: shown }) : shown })}</>
}

/** The menu's items, the picked one checked (menuitemradio, aria-checked).
 *  Checkpoint 114 (template-count-research.md): the five templates, then
 *  "Your templates" (only when one exists), then Save layout as template and
 *  Reset to default. */
function TemplateMenuItems({ onApply, onReset, onSaveAs, templates = BUILTIN_TEMPLATES }: { onApply: (name: string, run: () => void) => void; onReset?: () => void; onSaveAs?: () => void; templates?: typeof BUILTIN_TEMPLATES }) {
  const { name } = usePickedTemplate()
  const saved = readSavedTemplates()
  const item = (key: string, label: string, run: () => void) => (
    <DropdownMenuRadioItem key={key} value={label} onSelect={() => onApply(label, run)}>
      <span className="flex w-4 shrink-0 justify-center">{name === label && <Check size={14} aria-hidden="true" />}</span>
      {label}
    </DropdownMenuRadioItem>
  )
  return (
    <>
      <DropdownMenuRadioGroup value={name ?? ''}>
        {templates.map(t => item(t.key, i18nT(t.nameKey), t.apply))}
      </DropdownMenuRadioGroup>
      {saved.length > 0 && <>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="px-2 pb-0.5 pt-1 text-[12px] font-medium text-muted" data-testid="layout-tpl-yours">{i18nT('nav.layout_tb_your_templates')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={name ?? ''}>
          {saved.map(t => item(`saved-${t.name}`, t.name, () => restoreLayout(t.layout)))}
        </DropdownMenuRadioGroup>
      </>}
      {(onSaveAs || onReset) && <DropdownMenuSeparator />}
      {onSaveAs && (
        <DropdownMenuItem onSelect={onSaveAs} data-testid="layout-tpl-save-as">
          <span className="flex w-4 shrink-0" />{i18nT('nav.layout_tb_save_layout_template')}
        </DropdownMenuItem>
      )}
      {onReset && (
        // Checkpoint 96 (Muna): "Reset to default" stays as it is, and is
        // the checked row while the layout is the default.
        <DropdownMenuRadioGroup value={name ?? ''}>
          <DropdownMenuRadioItem value={i18nT(RESET_NAME_KEY)} onSelect={onReset} data-testid="layout-tpl-reset">
            <span className="flex w-4 shrink-0 justify-center">{name === i18nT(RESET_NAME_KEY) && <Check size={14} aria-hidden="true" />}</span>
            {i18nT('nav.rail_reset')}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      )}
    </>
  )
}

/** Checkpoint 96: the name Reset to default shows, and the menu's own
 *  "Default" entry (the layout a person starts with). Not Developer classic,
 *  which is a template of its own. The words live in one string,
 *  nav.layout_tb_tpl_default, so they are easy to change. */
const RESET_NAME_KEY = 'nav.layout_tb_tpl_default'
// Checkpoint 96: every Reset to default, in any option (it raises
// LAYOUT_RESET_EVENT), names the default, so the template button never keeps
// an old pick. A template's own reset is followed by its own name.
if (typeof window !== 'undefined') window.addEventListener(LAYOUT_RESET_EVENT, () => notePicked(i18nT(RESET_NAME_KEY)))

/** Checkpoint 92: option 1a's template menu, beside its Reset to default
 *  (so no Reset inside). A pick clears 1a's Undo list, as Reset does. */
export function TemplateMenu() {
  const apply = (name: string, run: () => void) => {
    run()
    clearRemovedStack()
    notePicked(name)
    announceLayout(i18nT('nav.layout_tb_tpl_applied', { name }))
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Btn data-testid="layout-1a-template">
          <TemplateButtonLabel /><ChevronDown size={14} aria-hidden="true" />
        </Btn>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="min-w-[200px]">
        {/* Checkpoint 97 (cp96 test F2): the same Reset to default row as 1b
            and 1c, checked while the layout is the default. */}
        <TemplateMenuItems onApply={apply} onReset={() => { resetAll(); clearRemovedStack(); announceLayout(i18nT('nav.layout_reset_done')) }} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** 1a's Reset to default names the template it matches (checkpoint 93). */
export const notePickedReset = () => notePicked(i18nT(RESET_NAME_KEY))

/* ── Undo and Redo over whole-layout snapshots ── */

/** How long after a store change the layout is read: the drag recorders and
 *  the sidebar's own row writes land within this. */
const SETTLE_MS = 150

function useLayoutHistory(on: boolean) {
  const h = useRef({ entry: [] as LayoutSnapshot, cur: [] as LayoutSnapshot, undo: [] as LayoutSnapshot[], redo: [] as LayoutSnapshot[], quiet: 0 })
  const [, bump] = useState(0)
  const timer = useRef(0)
  const held = useHeldItem()
  const dragId = useChromeDrag().id

  const check = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      const s = h.current
      // Mid-move (a held item, a drag): recorded once it lands.
      if (s.quiet || readHeldItem() || readChromeDrag().id) return
      const now = snapshotLayout()
      if (same(now, s.cur)) return
      s.undo.push(s.cur); s.redo = []; s.cur = now
      bump(x => x + 1)
    }, SETTLE_MS)
  }, [])

  // A fresh history each time editing opens. The stores can settle (the
  // sidebar writes its rows) just after open: that is taken as the start.
  useEffect(() => {
    if (!on) return
    const s = h.current
    s.entry = s.cur = snapshotLayout(); s.undo = []; s.redo = []; s.quiet = 1
    const t = window.setTimeout(() => { s.entry = s.cur = snapshotLayout(); s.quiet = 0; bump(x => x + 1) }, 400)
    bump(x => x + 1)
    return () => window.clearTimeout(t)
  }, [on])
  useEffect(() => {
    if (!on) return
    for (const e of LAYOUT_STORE_EVENTS) window.addEventListener(e, check)
    return () => { for (const e of LAYOUT_STORE_EVENTS) window.removeEventListener(e, check) }
  }, [on, check])
  useEffect(() => { if (on && !held && !dragId) check() }, [on, held, dragId, check])

  /** Run `change` as one step (a template), recorded once it has settled. */
  const step = useCallback((change: () => void) => {
    const s = h.current
    const before = s.cur
    s.quiet++
    change()
    window.setTimeout(() => {
      const now = snapshotLayout()
      if (!same(now, before)) { s.undo.push(before); s.redo = [] }
      s.cur = now; s.quiet--
      bump(x => x + 1)
    }, SETTLE_MS)
  }, [])
  /** Put a snapshot back without recording it; whatever the stores settle to
   *  is taken as where this step landed. */
  const put = useCallback((snap: LayoutSnapshot) => {
    const s = h.current
    s.quiet++
    restoreLayout(snap)
    s.cur = snap
    window.setTimeout(() => { s.cur = snapshotLayout(); s.quiet--; bump(x => x + 1) }, SETTLE_MS)
  }, [])
  const undo = useCallback(() => {
    const s = h.current
    const prev = s.undo.pop()
    if (!prev) return false
    s.redo.push(s.cur); put(prev); bump(x => x + 1)
    announceLayout(i18nT('nav.layout_tb_undone'))
    return true
  }, [put])
  const redo = useCallback(() => {
    const s = h.current
    const next = s.redo.pop()
    if (!next) return false
    s.undo.push(s.cur); put(next); bump(x => x + 1)
    announceLayout(i18nT('nav.layout_tb_redone'))
    return true
  }, [put])
  const changed = () => !same(snapshotLayout(), h.current.entry)
  const discard = () => { h.current.quiet++; restoreLayout(h.current.entry); h.current.quiet-- }
  return { canUndo: h.current.undo.length > 0, canRedo: h.current.redo.length > 0, undo, redo, step, changed, discard }
}

/* ── Hover and focus names (the shell's hover label look, hoverLabels.tsx) ── */

function useToolbarTip() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null)
  const show = (el: HTMLElement) => {
    const text = el.dataset.tbTip
    if (!text) return
    const r = el.getBoundingClientRect()
    setTip({ text, x: r.left + r.width / 2, y: r.top - 8 })
  }
  const props = (text: string) => ({
    'data-tb-tip': text,
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => show(e.currentTarget),
    onMouseLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget) },
    onBlur: () => setTip(null),
  })
  // Checkpoint 106: Escape hides it (WCAG 1.4.13) and goes no further.
  useEffect(() => {
    if (!tip) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setTip(null) }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [tip])
  const view = tip && (
    <div
      data-escape-tip=""
      aria-hidden="true"
      className="pointer-events-none fixed z-[9999] -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-card px-2.5 py-1 text-[13px] font-medium text-text shadow-lg"
      style={{ left: tip.x, top: tip.y }}
    >
      {tip.text}
    </div>
  )
  return { props, view, hide: () => setTip(null) }
}

/* ── The selected item (Remove acts on it) ── */

function useSelectedItem(on: boolean) {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => {
    if (!on) { setId(null); return }
    const pick = (e: Event) => {
      const t = e.target as Element | null
      if (!(t instanceof Element)) return
      const item = t.closest<HTMLElement>('[data-layout-item]')
      if (item) { const v = item.dataset.layoutItem ?? null; setId(v && canRemove(v) ? v : null); return }
      // The toolbar and its menus and dialogs keep the selection.
      if (t.closest('[data-edit-layout-toolbar], [role="menu"], [role="dialog"], [role="listbox"], [data-testid="undo-snackbar"]')) return
      if (e.type === 'pointerdown') setId(null)
    }
    window.addEventListener('pointerdown', pick, true)
    window.addEventListener('focusin', pick, true)
    return () => { window.removeEventListener('pointerdown', pick, true); window.removeEventListener('focusin', pick, true) }
  }, [on])
  // Gone from the window (removed, a template): nothing is selected.
  useEffect(() => {
    if (!id) return
    const t = window.setInterval(() => { if (!document.querySelector(`[data-layout-item="${CSS.escape(id)}"]`)) setId(null) }, 300)
    return () => window.clearInterval(t)
  }, [id])
  return [id, setId] as const
}

/** A ring around the selected item, drawn over the window. */
function SelectedRing({ id }: { id: string | null }) {
  const [box, setBox] = useState<DOMRect | null>(null)
  useEffect(() => {
    if (!id) { setBox(null); return }
    let raf = 0
    const tick = () => {
      const r = document.querySelector(`[data-layout-item="${CSS.escape(id)}"]`)?.getBoundingClientRect() ?? null
      setBox(b => (b && r && b.x === r.x && b.y === r.y && b.width === r.width && b.height === r.height ? b : r))
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
  }, [id])
  if (!box || box.width === 0) return null
  return <div aria-hidden="true" data-testid="layout-tb-selected" className="pointer-events-none fixed z-[72] rounded-lg ring-2 ring-accent" style={{ left: box.left - 2, top: box.top - 2, width: box.width + 4, height: box.height + 4 }} />
}

/* ── The focus hint (keyboard help "? button + focus hint") ── */

const FOCUS_HINT_ID = 'layout-tb-focus-hint'
const ITEM_HINT_ID = 'layout-kbd-item-hint'

function FocusHint({ on }: { on: boolean }) {
  const held = useHeldItem()
  const [at, setAt] = useState<{ x: number; y: number; above: boolean } | null>(null)
  const target = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!on) { setAt(null); return }
    const place = () => {
      const el = target.current
      if (!el?.isConnected || el !== document.activeElement) { setAt(null); return }
      const r = el.getBoundingClientRect()
      const above = !!el.closest('[data-shell-bottom-bar]')
      setAt({ x: r.left, y: above ? r.top - 34 : r.bottom + 6, above })
    }
    const onFocus = (e: FocusEvent) => {
      const item = (e.target as Element | null)?.closest?.<HTMLElement>('[data-layout-item]')
      if (!item || !item.matches(':focus-visible')) { target.current = null; setAt(null); return }
      target.current = item
      // Tie the hint to the item for screen readers too.
      const ids = new Set((item.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean))
      ids.add(FOCUS_HINT_ID)
      item.setAttribute('aria-describedby', [...ids].join(' '))
      place()
    }
    const onBlur = () => requestAnimationFrame(place)
    const onPointer = () => { target.current = null; setAt(null) }
    window.addEventListener('focusin', onFocus, true)
    window.addEventListener('focusout', onBlur, true)
    window.addEventListener('pointerdown', onPointer, true)
    const t = window.setInterval(place, 200)
    return () => {
      window.removeEventListener('focusin', onFocus, true)
      window.removeEventListener('focusout', onBlur, true)
      window.removeEventListener('pointerdown', onPointer, true)
      window.clearInterval(t)
      for (const el of document.querySelectorAll<HTMLElement>('[data-layout-item]')) {
        const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(x => x && x !== FOCUS_HINT_ID)
        el.setAttribute('aria-describedby', ids.join(' ') || ITEM_HINT_ID)
      }
    }
  }, [on])
  if (!on) return null
  // Always in the page (screen readers read it through aria-describedby);
  // shown only while keyboard focus is on an item.
  return (
    <div
      id={FOCUS_HINT_ID}
      data-testid="layout-tb-focus-hint"
      className="pointer-events-none fixed z-[9998] whitespace-nowrap rounded-md border border-border bg-card px-2.5 py-1 text-[12px] font-medium text-text shadow-lg"
      style={at ? { left: at.x, top: at.y } : { left: -9999, top: 0, opacity: 0 }}
    >
      {i18nT(held ? 'nav.layout_tb_held_hint' : 'nav.layout_tb_focus_hint')}
    </div>
  )
}

/* ── 1b's toolbar, as at checkpoint 113 (checkpoint 115: 1b keeps it) ── */


function ClassicToolbarBar() {
  const onWindow = useDragOnlyEditing()
  const option = useEditOption()
  const on = onWindow && option === 'toolbar'
  const railWidth = useRailWidth()
  const announcement = useLayoutAnnouncement()
  const kbdHelp = useKbdHelp()
  const hist = useLayoutHistory(on)
  const [selected, setSelected] = useSelectedItem(on)
  const tip = useToolbarTip()
  // Checkpoint 94: the toolbar can be moved anywhere on screen, by its grip
  // (drag, or Enter then arrow keys). Kept for this edit; back home on close.
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [moving, setMoving] = useState(false)
  const movingRef = useRef(false)
  movingRef.current = moving
  const moveBox = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!on) { setOffset({ x: 0, y: 0 }); setMoving(false) } }, [on])
  /** `next`, kept so the toolbar stays fully on screen (8px margin). */
  const clampOffset = useCallback((next: { x: number; y: number }, now: { x: number; y: number }) => {
    const r = moveBox.current?.querySelector('[data-edit-layout-toolbar]')?.getBoundingClientRect()
    if (!r) return next
    const home = { left: r.left - now.x, top: r.top - now.y }
    const M = 8
    // Never over the prototype band above the window.
    const top = Math.max(0, document.querySelector('[data-testid="dashboard-shell"]')?.getBoundingClientRect().top ?? 0) + M
    return {
      x: Math.min(window.innerWidth - M - r.width - home.left, Math.max(M - home.left, next.x)),
      y: Math.min(window.innerHeight - M - r.height - home.top, Math.max(top - home.top, next.y)),
    }
  }, [])
  const onGripPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    const start = { px: e.clientX, py: e.clientY, ...offset }
    let cur = offset
    const move = (ev: PointerEvent) => {
      cur = clampOffset({ x: start.x + ev.clientX - start.px, y: start.y + ev.clientY - start.py }, cur)
      setOffset(cur)
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const onGripKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); e.stopPropagation()
      setMoving(m => !m)
      announceLayout(i18nT(moving ? 'nav.layout_tb_move_done' : 'nav.layout_tb_move_start'))
      return
    }
    if (moving && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMoving(false); announceLayout(i18nT('nav.layout_tb_move_done')); return }
    if (!moving) return
    const step = e.shiftKey ? 64 : 16
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] as [number, number] | undefined
    if (!d) return
    e.preventDefault(); e.stopPropagation()
    setOffset(o => clampOffset({ x: o.x + d[0], y: o.y + d[1] }, o))
  }
  const lineId = useId()

  const [addOpen, setAddOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [nameOpen, setNameOpen] = useState(false)
  const [saved, setSaved] = useState<SavedTemplate[]>(readSavedTemplates)
  const [trashOver, setTrashOver] = useState(false)
  const addOpenRef = useRef(false)
  const helpOpenRef = useRef(false)
  addOpenRef.current = addOpen
  helpOpenRef.current = helpOpen

  const barRef = useRef<HTMLDivElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const trashRef = useRef<HTMLButtonElement>(null)
  const helpRef = useRef<HTMLButtonElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)

  // The picked template as it stood when editing opened, for Cancel.
  const pickedOnOpen = useRef<PickedTemplate | null>(null)
  useEffect(() => { if (on) pickedOnOpen.current = readPickedTemplate() }, [on])
  const leave = useCallback(() => {
    clearRemovedStack()
    setLayoutEditing(false)
  }, [])
  const cancel = useCallback(() => {
    if (hist.changed()) setDiscardOpen(true)
    else leave()
  }, [hist, leave])
  const save = () => { announceLayout(i18nT('nav.layout_tb_saved')); leave() }

  // Checkpoint 91: option 1b's dotted grid (toolbarEdit.css).
  useEffect(() => {
    // Checkpoint 94: dots on 1b only again (1c has its own signal).
    if (!on || option !== 'toolbar') return
    document.documentElement.setAttribute('data-edit-dotted', '')
    return () => document.documentElement.removeAttribute('data-edit-dotted')
  }, [on, option])
  // Checkpoint 94: marked while an item is dragged (1b and 1c), so the areas'
  // outlines show only then (toolbarEdit.css, quietEdit.css).
  const nativeDrag = useNativeDragging()
  const chromeDragId = useChromeDrag().id
  const dragNow = nativeDrag || chromeDragId !== null
  useEffect(() => {
    if (!on || !dragNow) return
    document.documentElement.setAttribute('data-edit-dragging', '')
    return () => document.documentElement.removeAttribute('data-edit-dragging')
  }, [on, dragNow])
  // Focus the toolbar on open; give focus back on close (WCAG 2.4.3).
  useEffect(() => {
    if (!on) return
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    requestAnimationFrame(() => barRef.current?.querySelector<HTMLElement>('[data-tb][tabindex="0"]')?.focus())
    return () => {
      const back = returnTo.current
      if (back?.isConnected) back.focus()
    }
  }, [on])

  // Keys: Escape is Cancel (unless a move or a control took it), Cmd/Ctrl+Z
  // undo, Shift+Cmd/Ctrl+Z (or Ctrl+Y) redo, ? the help sheet.
  const anyDialog = discardOpen || nameOpen || sheetOpen
  useEffect(() => {
    if (!on || anyDialog) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      const typing = t instanceof Element && !!t.closest('input, textarea, [contenteditable="true"]')
      if (e.key === 'Escape' && !readHeldItem() && !e.defaultPrevented) {
        if (movingRef.current) return
        // Checkpoint 106: an open tip, menu, list or dialog takes this Escape.
        if (escapeOwnedByOverlay()) return
        // Checkpoint 99: Escape during a whole-bar drag cancels the drag only (barMove.tsx).
        if (document.documentElement.hasAttribute('data-bar-dragging')) return
        // Checkpoint 96: Escape closes Chat focused's open sidebar first.
        if (document.documentElement.hasAttribute('data-chat-focused-open')) return
        // An open list, popover or menu closes on its own Escape; edit mode stays.
        if (addOpenRef.current || helpOpenRef.current) return
        if (t instanceof Element && t.closest('[role="menu"]')) return
        e.preventDefault(); e.stopPropagation(); cancel(); return
      }
      if (typing) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && !e.altKey && k === 'z') { e.preventDefault(); setRemoved(null); if (e.shiftKey) hist.redo(); else hist.undo(); return }
      if (mod && !e.altKey && k === 'y' && !IS_MAC) { e.preventDefault(); setRemoved(null); hist.redo(); return }
      if (e.key === '?' && kbdHelp === 'sheet' && !mod) { e.preventDefault(); setSheetOpen(true) }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [on, anyDialog, cancel, hist, kbdHelp])

  // The Gmail-style Undo message after a removal (as option 1).
  const [removed, setRemoved] = useState<{ label: string; at: number } | null>(null)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (!on) { setRemoved(null); return }
    let last = readRemovedStack().length
    const sync = () => {
      const stack = readRemovedStack()
      const top = stack[stack.length - 1]
      if (stack.length > last && top?.kind === 'removed') { setRemoved({ label: top.label, at: top.at }); hideUndo() }
      last = stack.length
    }
    window.addEventListener(UNDO_EVENT, sync)
    return () => window.removeEventListener(UNDO_EVENT, sync)
  }, [on])
  useEffect(() => {
    if (!removed || paused) return
    const t = window.setTimeout(() => setRemoved(null), 10_000)
    return () => window.clearTimeout(t)
  }, [removed, paused])

  // The Remove button as a drop target for the sidebar's pointer drag
  // (dnd-kit), which native drop handlers never see: the pointer is followed
  // while an item is dragged, and a release over the button removes it once
  // the sidebar has put the item back.
  const drag = useChromeDrag()
  useEffect(() => {
    if (!on || !drag.id) { setTrashOver(false); return }
    const id = drag.id
    const over = (x: number, y: number) => {
      const r = trashRef.current?.getBoundingClientRect()
      return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
    }
    const move = (e: PointerEvent) => setTrashOver(over(e.clientX, e.clientY))
    const up = (e: PointerEvent) => {
      if (!over(e.clientX, e.clientY)) return
      setTrashOver(false)
      window.setTimeout(() => hideFromCanvas(id, layoutItemLabel(id)), 60)
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', up, true)
    return () => { window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true) }
  }, [on, drag.id])

  // One Tab stop; arrow keys move between the controls (W3C APG toolbar).
  const [tbIdx, setTbIdx] = useState(0)
  const controls = () => [...(barRef.current?.querySelectorAll<HTMLElement>('[data-tb]') ?? [])]
  const showHelpBtn = kbdHelp === 'icon' || kbdHelp === 'sheet'
  useLayoutEffect(() => {
    const list = controls()
    const i = Math.min(tbIdx, list.length - 1)
    list.forEach((el, j) => { el.tabIndex = j === i ? 0 : -1 })
  })
  const onBarKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = controls()
    let i = list.indexOf(document.activeElement as HTMLElement)
    if (i < 0) return
    if (e.key === 'ArrowRight') i = (i + 1) % list.length
    else if (e.key === 'ArrowLeft') i = (i - 1 + list.length) % list.length
    else if (e.key === 'Home') i = 0
    else if (e.key === 'End') i = list.length - 1
    else return
    e.preventDefault()
    setTbIdx(i)
    list[i]?.focus()
  }
  const onBarFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    const i = controls().indexOf(e.target as HTMLElement)
    if (i >= 0 && i !== tbIdx) setTbIdx(i)
  }

  if (!on) return null

  const removeSelected = () => {
    if (selected) { hideFromCanvas(selected, layoutItemLabel(selected)); setSelected(null) }
    else announceLayout(i18nT('nav.layout_tb_remove_none'))
  }
  const removeName = selected ? i18nT('nav.layout_tb_remove_item', { item: layoutItemLabel(selected) }) : i18nT('nav.layout_tb_remove')
  const applyTemplate = (name: string, apply: () => void) => {
    hist.step(apply)
    notePicked(name)
    announceLayout(i18nT('nav.layout_tb_tpl_applied', { name }))
  }
  const menuCls = 'min-w-[200px]'
  const kbdLine = i18nT('nav.layout_tb_kbd_line')

  return (
    <OverlayPortal>
      {/* Read out every change (option 1's bar, which did this, is off here). */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
      {removed && (
        <SnackbarSpot>
          <div
            data-testid="undo-snackbar"
            className={SNACKBAR_CLS}
            onPointerEnter={() => setPaused(true)}
            onPointerLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            <span className="min-w-0 truncate">{i18nT('nav.layout_removed', { item: removed.label })}</span>
            <button type="button" className={SNACKBAR_ACTION_CLS} onClick={() => { setRemoved(null); hist.undo() }}>{i18nT('nav.layout_undo')}</button>
          </div>
        </SnackbarSpot>
      )}
      <SelectedRing id={selected} />
      <FocusHint on={kbdHelp === 'sheet'} />
      {tip.view}
      <div
        className="pointer-events-none fixed right-2 z-[60] flex flex-col items-center gap-1.5 px-4"
        // Where option 1's bar sits: above the bottom bar, with room for the
        // bottom-bar items' arrows and "⋯".
        style={{ left: railWidth, bottom: STATUS_BAR_EDIT_HEIGHT + 36 }}
      >
        <div ref={moveBox} className="flex flex-col items-center gap-1.5" style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }} data-testid="layout-tb-move-box">
        <div
          ref={barRef}
          data-edit-layout-bar=""
          data-edit-layout-toolbar=""
          role="toolbar"
          aria-label={i18nT('nav.rail_customize_title')}
          aria-describedby={lineId}
          onKeyDown={onBarKey}
          onFocus={onBarFocus}
          className="pointer-events-auto flex max-w-full items-center gap-1 rounded-xl border border-border bg-bg-elevated p-1.5 text-text shadow-2xl"
          data-testid="layout-toolbar"
        >
          <button
            type="button"
            data-tb=""
            aria-label={i18nT('nav.layout_tb_move')}
            aria-pressed={moving}
            {...tip.props(i18nT('nav.layout_tb_move_tip'))}
            onPointerDown={onGripPointerDown}
            onKeyDown={onGripKey}
            className={`flex h-8 w-5 cursor-grab items-center justify-center rounded-md border-none bg-transparent text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing ${moving ? 'bg-accent-subtle text-text ring-2 ring-accent' : ''}`}
            data-testid="layout-tb-move"
          >
            <GripVertical size={14} aria-hidden="true" />
          </button>
          <Btn ref={addRef} data-tb="" aria-haspopup="listbox" aria-expanded={addOpen} onClick={() => { setRemoved(null); setAddOpen(o => !o) }} className="h-8 px-3">
            <Plus size={16} aria-hidden="true" />{i18nT('nav.layout_tb_add')}
          </Btn>
          <Btn
            ref={trashRef}
            data-tb=""
            aria-label={removeName}
            {...tip.props(selected ? `${removeName} (Delete)` : i18nT('nav.layout_tb_remove_hint'))}
            onClick={removeSelected}
            onDragOver={e => { if (e.dataTransfer.types.includes(SHELL_ITEM_MIME)) { e.preventDefault(); setTrashOver(true) } }}
            onDragLeave={() => setTrashOver(false)}
            onDrop={e => {
              const id = e.dataTransfer.getData(SHELL_ITEM_MIME)
              setTrashOver(false)
              if (!id) return
              e.preventDefault()
              hideFromCanvas(id, layoutItemLabel(id))
            }}
            className={`${iconBtn} ${trashOver ? '!border-danger !bg-danger-subtle text-danger' : ''}`}
            data-testid="layout-tb-remove"
          >
            <Trash2 size={16} aria-hidden="true" />
          </Btn>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Btn data-tb="" className="h-8 px-3" data-testid="layout-tb-template">
                <TemplateButtonLabel /><ChevronDown size={14} aria-hidden="true" />
              </Btn>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className={menuCls} onCloseAutoFocus={e => e.preventDefault()}>
              <TemplateMenuItems
                onApply={applyTemplate}
                onReset={() => { hist.step(resetAll); notePickedReset(); announceLayout(i18nT('nav.layout_reset_done')) }}
              />
            </DropdownMenuContent>
          </DropdownMenu>
          <span role="separator" aria-orientation="vertical" className="mx-1 h-5 w-px bg-border-strong" />
          <Btn data-tb="" aria-label={i18nT('nav.layout_tb_undo')} aria-keyshortcuts={`${IS_MAC ? 'Meta' : 'Control'}+Z`} aria-disabled={!hist.canUndo} {...tip.props(`${i18nT('nav.layout_tb_undo')} (${KEY_UNDO})`)} onClick={() => { setRemoved(null); hist.undo() }} className={iconBtn} data-testid="layout-tb-undo">
            <Undo2 size={16} aria-hidden="true" />
          </Btn>
          <Btn data-tb="" aria-label={i18nT('nav.layout_tb_redo')} aria-keyshortcuts={`Shift+${IS_MAC ? 'Meta' : 'Control'}+Z`} aria-disabled={!hist.canRedo} {...tip.props(`${i18nT('nav.layout_tb_redo')} (${KEY_REDO})`)} onClick={() => { setRemoved(null); hist.redo() }} className={iconBtn} data-testid="layout-tb-redo">
            <Redo2 size={16} aria-hidden="true" />
          </Btn>
          {showHelpBtn && (
            <Btn
              ref={helpRef}
              data-tb=""
              aria-label={i18nT('nav.layout_tb_help')}
              aria-expanded={kbdHelp === 'icon' ? helpOpen : sheetOpen}
              aria-keyshortcuts={kbdHelp === 'sheet' ? '?' : undefined}
              {...tip.props(kbdHelp === 'sheet' ? `${i18nT('nav.layout_tb_help')} (?)` : i18nT('nav.layout_tb_help'))}
              onClick={() => { tip.hide(); if (kbdHelp === 'sheet') setSheetOpen(true); else setHelpOpen(o => !o) }}
              className={iconBtn}
              data-testid="layout-tb-help"
            >
              <CircleHelp size={16} aria-hidden="true" />
            </Btn>
          )}
          <span className="w-6" />
          <Btn data-tb="" onClick={cancel} className="h-8 border-transparent px-3" data-testid="layout-tb-cancel">{i18nT('nav.layout_tb_cancel')}</Btn>
          <span className="flex">
            <Btn data-tb="" primary onClick={save} className="h-8 rounded-r-none px-3" data-testid="layout-tb-save">{i18nT('nav.layout_tb_save')}</Btn>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Btn data-tb="" primary aria-label={i18nT('nav.layout_tb_save_more')} {...tip.props(i18nT('nav.layout_tb_save_more'))} className="h-8 w-7 justify-center rounded-l-none border-l-accent-fg/25 px-0" data-testid="layout-tb-save-more">
                  <ChevronDown size={14} aria-hidden="true" />
                </Btn>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="end" className={menuCls}>
                <DropdownMenuItem onSelect={save}>{i18nT('nav.layout_tb_save')}</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setNameOpen(true)}>{i18nT('nav.layout_tb_save_template')}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </span>
        </div>
        {/* The keyboard line: shown under the toolbar in "Under the toolbar";
            kept for screen readers (the toolbar's description) in every choice. */}
        <span id={lineId} className={kbdHelp === 'under' ? 'pointer-events-auto text-[12px] text-muted' : 'sr-only'} data-testid="layout-tb-kbd-line">{kbdLine}</span>
        </div>
      </div>
      {/* Checkpoint 96: 1b's list asks where to add; 1c opens a dialog. */}
      {addOpen && <AddList zone={allInZone() ?? 'sidebar'} zones={ADD_ZONES} above anchor={addRef} onAdd={(id, z) => moveInto(id, z, 'end')} onClose={() => { setAddOpen(false); addRef.current?.focus() }} />}
      {helpOpen && kbdHelp === 'icon' && <HelpPopover anchor={helpRef} text={kbdLine} onClose={() => { setHelpOpen(false); helpRef.current?.focus() }} />}
      <Modal open={sheetOpen} onClose={() => { setSheetOpen(false); requestAnimationFrame(() => helpRef.current?.focus()) }} title={i18nT('nav.layout_tb_help')} maxWidth={420}
        footer={<Btn primary onClick={() => { setSheetOpen(false); requestAnimationFrame(() => helpRef.current?.focus()) }}>{i18nT('nav.layout_tb_close')}</Btn>}>
        <dl className="m-0 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-[13px]" data-testid="layout-tb-help-sheet">
          {([
            [['Tab'], 'nav.layout_tb_sheet_tab'],
            [['Space'], 'nav.layout_tb_sheet_space'],
            [['↑', '↓', '←', '→'], 'nav.layout_tb_sheet_arrows'],
            [['Esc'], 'nav.layout_tb_sheet_esc'],
            [['Shift+F10'], 'nav.layout_tb_sheet_menu'],
            [['Delete'], 'nav.layout_tb_sheet_delete'],
            [[KEY_UNDO], 'nav.layout_tb_undo'],
            [[KEY_REDO], 'nav.layout_tb_redo'],
            [['?'], 'nav.layout_tb_sheet_help'],
          ] as const).map(([keys, label]) => (
            <div key={label} className="contents">
              <dt className="flex gap-1 whitespace-nowrap">{keys.map(k => <kbd key={k} className="rounded border border-border bg-bg px-1.5 font-mono text-[11px] text-muted">{k}</kbd>)}</dt>
              <dd className="m-0 text-text">{i18nT(label)}</dd>
            </div>
          ))}
        </dl>
      </Modal>
      <Modal open={discardOpen} onClose={() => setDiscardOpen(false)} title={i18nT('nav.layout_tb_discard_title')} maxWidth={440}
        footer={<>
          <Btn autoFocus onClick={() => setDiscardOpen(false)} data-testid="layout-tb-keep">{i18nT('nav.layout_tb_keep')}</Btn>
          <Btn danger onClick={() => { setDiscardOpen(false); hist.discard(); writePickedTemplate(pickedOnOpen.current); leave() }} data-testid="layout-tb-discard">{i18nT('nav.layout_tb_discard')}</Btn>
        </>}>
        <p className="m-0 text-sm text-text">{i18nT('nav.layout_tb_discard_body')}</p>
      </Modal>
      <TemplateNameDialog
        open={nameOpen}
        taken={name => [i18nT(RESET_NAME_KEY), ...BUILTIN_TEMPLATES.map(t => i18nT(t.nameKey)), ...saved.map(t => t.name)].some(n => n.toLowerCase() === name.toLowerCase())}
        onClose={() => setNameOpen(false)}
        onSave={name => {
          const next = [...saved, { name, layout: snapshotLayout() }]
          writeSavedTemplates(next); setSaved(next); setNameOpen(false)
          announceLayout(i18nT('nav.layout_tb_tpl_saved', { name }))
        }}
      />
    </OverlayPortal>
  )
}

function HelpPopover({ anchor, text, onClose }: { anchor: React.RefObject<HTMLButtonElement | null>; text: string; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; bottom: number } | null>(null)
  useLayoutEffect(() => {
    const r = anchor.current?.getBoundingClientRect()
    if (r) setPos({ left: Math.max(8, r.left + r.width / 2 - 150), bottom: window.innerHeight - r.top + 8 })
  }, [anchor])
  useEffect(() => {
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !anchor.current?.contains(t)) onClose() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true) }
  }, [anchor, onClose])
  return (
    <div ref={ref} role="note" data-testid="layout-tb-help-popover" className="fixed z-[86] w-[300px] rounded-xl border border-border bg-bg-elevated px-3 py-2.5 text-[13px] text-text shadow-2xl" style={pos ?? { visibility: 'hidden' }}>
      {text}
    </div>
  )
}

/* ── The toolbar ── */

const KEY_UNDO = IS_MAC ? '⌘Z' : 'Ctrl+Z'
const KEY_REDO = IS_MAC ? '⇧⌘Z' : 'Ctrl+Shift+Z'

const iconBtn = 'h-8 w-8 justify-center border-transparent px-0 aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:border-transparent aria-disabled:hover:bg-transparent'

/** Checkpoint 114 (Muna): where the toolbar's top edge sits, 2/3 of the way
 *  down the app window, so it starts the bottom third. The app window (not
 *  the browser window) is the box measured: no source, my choice. */
const TOOLBAR_CHAT_GAP = 64
function useToolbarTop(on: boolean): number {
  const [top, setTop] = useState(() => Math.round(window.innerHeight * 2 / 3))
  useLayoutEffect(() => {
    if (!on) return
    const read = () => {
      const r = document.querySelector('[data-testid="dashboard-shell"]')?.getBoundingClientRect()
      let at = r && r.height > 0 ? r.top + r.height * 2 / 3 : window.innerHeight * 2 / 3
      // Checkpoint 119 (Muna): at least 64px (the conductor's pick, no source)
      // between the toolbar's bottom edge and the top of the page's chat box.
      // Too short for that: just under the top bar, never over the chat box.
      const h = document.querySelector('[data-testid="layout-toolbar"]')?.getBoundingClientRect().height || 46
      const chat = document.querySelector('[data-muted-composer]')?.getBoundingClientRect()
      if (chat && chat.height > 0) at = Math.min(at, chat.top - TOOLBAR_CHAT_GAP - h)
      const bar = document.querySelector('header.topbar-glass')?.getBoundingClientRect()
      const floor = (bar && bar.height > 0 ? bar.bottom : r?.top ?? 0) + 8
      setTop(Math.round(Math.max(at, floor)))
    }
    read()
    // The toolbar and the page draw after edit mode opens: read once more then.
    const f = requestAnimationFrame(() => requestAnimationFrame(read))
    window.addEventListener('resize', read)
    return () => { cancelAnimationFrame(f); window.removeEventListener('resize', read) }
  }, [on])
  return top
}

/** Edit mode's toolbars: 1b's (as at checkpoint 113) and 1c's one row. */
export function ToolbarEditBar() {
  return <><ClassicToolbarBar /><QuietToolbarBar /></>
}

/**
 * Checkpoint 114 (Muna, docs/edit-mode-title-toolbar-research.md): one row,
 * in Crew's own buttons and menus. Checkpoint 115 (Muna): 1c only; 1a and 1b
 * keep their own bars and Add, as at checkpoint 113:
 *
 *   ⠿ Editing layout | Layout: Simplest ▾  + Add item | ↶ ↷ | Cancel  Save layout
 *
 * No trash: an item is removed from its own ⋯ menu (Remove), with the Delete
 * key, and Undo puts it back. Save as template moved into the Layout menu as
 * "Save layout as template". The grip still moves the toolbar.
 */
function QuietToolbarBar() {
  const onWindow = useDragOnlyEditing()
  const option = useEditOption()
  const templateSet = useTemplateSet()
  const on = onWindow && option === 'quiet'
  const railWidth = useRailWidth()
  const announcement = useLayoutAnnouncement()
  const hist = useLayoutHistory(on)
  const tip = useToolbarTip()
  const top = useToolbarTop(on)
  // Checkpoint 94: the toolbar can be moved anywhere on screen, by its grip
  // (drag, or Enter then arrow keys). Kept for this edit; back home on close.
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [moving, setMoving] = useState(false)
  const movingRef = useRef(false)
  movingRef.current = moving
  const moveBox = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!on) { setOffset({ x: 0, y: 0 }); setMoving(false) } }, [on])
  /** `next`, kept so the toolbar stays fully on screen (8px margin). */
  const clampOffset = useCallback((next: { x: number; y: number }, now: { x: number; y: number }) => {
    const r = moveBox.current?.querySelector('[data-edit-layout-toolbar]')?.getBoundingClientRect()
    if (!r) return next
    const home = { left: r.left - now.x, top: r.top - now.y }
    const M = 8
    // Never over the prototype band above the window.
    const minTop = Math.max(0, document.querySelector('[data-testid="dashboard-shell"]')?.getBoundingClientRect().top ?? 0) + M
    return {
      x: Math.min(window.innerWidth - M - r.width - home.left, Math.max(M - home.left, next.x)),
      y: Math.min(window.innerHeight - M - r.height - home.top, Math.max(minTop - home.top, next.y)),
    }
  }, [])
  const onGripPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    const start = { px: e.clientX, py: e.clientY, ...offset }
    let cur = offset
    const move = (ev: PointerEvent) => {
      cur = clampOffset({ x: start.x + ev.clientX - start.px, y: start.y + ev.clientY - start.py }, cur)
      setOffset(cur)
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const onGripKey = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); e.stopPropagation()
      setMoving(m => !m)
      announceLayout(i18nT(moving ? 'nav.layout_tb_move_done' : 'nav.layout_tb_move_start'))
      return
    }
    if (moving && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMoving(false); announceLayout(i18nT('nav.layout_tb_move_done')); return }
    if (!moving) return
    const step = e.shiftKey ? 64 : 16
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key] as [number, number] | undefined
    if (!d) return
    e.preventDefault(); e.stopPropagation()
    setOffset(o => clampOffset({ x: o.x + d[0], y: o.y + d[1] }, o))
  }
  const lineId = useId()
  const modeId = useId()
  const gripHowId = useId()

  const [addOpen, setAddOpen] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [nameOpen, setNameOpen] = useState(false)
  const [saved, setSaved] = useState<SavedTemplate[]>(readSavedTemplates)
  const addOpenRef = useRef(false)
  addOpenRef.current = addOpen
  // Checkpoint 119: the keyboard shortcuts button's popover.
  const [keysOpen, setKeysOpen] = useState(false)
  const keysOpenRef = useRef(false)
  keysOpenRef.current = keysOpen
  const keysRef = useRef<HTMLButtonElement>(null)

  const barRef = useRef<HTMLDivElement>(null)
  const addRef = useRef<HTMLButtonElement>(null)
  const returnTo = useRef<HTMLElement | null>(null)

  // The picked template as it stood when editing opened, for Cancel.
  const pickedOnOpen = useRef<PickedTemplate | null>(null)
  useEffect(() => { if (on) pickedOnOpen.current = readPickedTemplate() }, [on])
  const leave = useCallback(() => {
    clearRemovedStack()
    setLayoutEditing(false)
  }, [])
  const cancel = useCallback(() => {
    if (hist.changed()) setDiscardOpen(true)
    else leave()
  }, [hist, leave])
  const save = () => { announceLayout(i18nT('nav.layout_tb_saved')); leave() }

  // Checkpoint 94: marked while an item is dragged (1b and 1c), so the areas'
  // outlines show only then (toolbarEdit.css, quietEdit.css).
  const nativeDrag = useNativeDragging()
  const chromeDragId = useChromeDrag().id
  const dragNow = nativeDrag || chromeDragId !== null
  useEffect(() => {
    if (!on || !dragNow) return
    document.documentElement.setAttribute('data-edit-dragging', '')
    return () => document.documentElement.removeAttribute('data-edit-dragging')
  }, [on, dragNow])
  // Focus the toolbar on open; give focus back on close (WCAG 2.4.3).
  useEffect(() => {
    if (!on) return
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    requestAnimationFrame(() => barRef.current?.querySelector<HTMLElement>('[data-tb][tabindex="0"]')?.focus())
    return () => {
      const back = returnTo.current
      if (back?.isConnected) back.focus()
    }
  }, [on])

  // Keys: Escape is Cancel (unless a move or a control took it), Cmd/Ctrl+Z
  // undo, Shift+Cmd/Ctrl+Z (or Ctrl+Y) redo.
  const anyDialog = discardOpen || nameOpen
  useEffect(() => {
    if (!on || anyDialog) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      const typing = t instanceof Element && !!t.closest('input, textarea, [contenteditable="true"]')
      if (e.key === 'Escape' && !readHeldItem() && !e.defaultPrevented) {
        if (movingRef.current) return
        // Checkpoint 106: an open tip, menu, list or dialog takes this Escape.
        if (escapeOwnedByOverlay()) return
        // Checkpoint 96: Escape closes Chat focused's open sidebar first.
        if (document.documentElement.hasAttribute('data-chat-focused-open')) return
        // An open window or menu closes on its own Escape; edit mode stays.
        if (addOpenRef.current || keysOpenRef.current) return
        if (t instanceof Element && t.closest('[role="menu"]')) return
        e.preventDefault(); e.stopPropagation(); cancel(); return
      }
      if (typing) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && !e.altKey && k === 'z') { e.preventDefault(); setRemoved(null); if (e.shiftKey) hist.redo(); else hist.undo(); return }
      if (mod && !e.altKey && k === 'y' && !IS_MAC) { e.preventDefault(); setRemoved(null); hist.redo() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [on, anyDialog, cancel, hist])

  // The Gmail-style Undo message after a removal (as option 1).
  const [removed, setRemoved] = useState<{ label: string; at: number } | null>(null)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (!on) { setRemoved(null); return }
    let last = readRemovedStack().length
    const sync = () => {
      const stack = readRemovedStack()
      const top = stack[stack.length - 1]
      if (stack.length > last && top?.kind === 'removed') { setRemoved({ label: top.label, at: top.at }); hideUndo() }
      last = stack.length
    }
    window.addEventListener(UNDO_EVENT, sync)
    return () => window.removeEventListener(UNDO_EVENT, sync)
  }, [on])
  useEffect(() => {
    if (!removed || paused) return
    const t = window.setTimeout(() => setRemoved(null), 10_000)
    return () => window.clearTimeout(t)
  }, [removed, paused])

  // One Tab stop; arrow keys move between the controls (W3C APG toolbar).
  const [tbIdx, setTbIdx] = useState(0)
  const controls = () => [...(barRef.current?.querySelectorAll<HTMLElement>('[data-tb]') ?? [])]
  useLayoutEffect(() => {
    const list = controls()
    const i = Math.min(tbIdx, list.length - 1)
    list.forEach((el, j) => { el.tabIndex = j === i ? 0 : -1 })
  })
  const onBarKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = controls()
    let i = list.indexOf(document.activeElement as HTMLElement)
    if (i < 0) return
    if (e.key === 'ArrowRight') i = (i + 1) % list.length
    else if (e.key === 'ArrowLeft') i = (i - 1 + list.length) % list.length
    else if (e.key === 'Home') i = 0
    else if (e.key === 'End') i = list.length - 1
    else return
    e.preventDefault()
    setTbIdx(i)
    list[i]?.focus()
  }
  const onBarFocus = (e: React.FocusEvent<HTMLDivElement>) => {
    const i = controls().indexOf(e.target as HTMLElement)
    if (i >= 0 && i !== tbIdx) setTbIdx(i)
  }

  if (!on) return null

  const applyTemplate = (name: string, apply: () => void) => {
    hist.step(apply)
    notePicked(name)
    announceLayout(i18nT('nav.layout_tb_tpl_applied', { name }))
  }
  const menuCls = 'min-w-[220px]'
  const sep = <span role="separator" aria-orientation="vertical" className="mx-1 h-5 w-px shrink-0 bg-border-strong" />

  return (
    <OverlayPortal>
      {/* Read out every change (option 1's bar, which did this, is off here). */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>
      {removed && (
        <SnackbarSpot>
          <div
            data-testid="undo-snackbar"
            className={SNACKBAR_CLS}
            onPointerEnter={() => setPaused(true)}
            onPointerLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={() => setPaused(false)}
          >
            <span className="min-w-0 truncate">{i18nT('nav.layout_removed', { item: removed.label })}</span>
            <button type="button" className={SNACKBAR_ACTION_CLS} onClick={() => { setRemoved(null); hist.undo() }}>{i18nT('nav.layout_undo')}</button>
          </div>
        </SnackbarSpot>
      )}
      {tip.view}
      <div
        className="pointer-events-none fixed right-2 z-[60] flex justify-center px-4"
        // Checkpoint 114: centered over the page area (right of the
        // sidebar), its top edge 2/3 of the way down the app window.
        style={{ left: railWidth, top }}
        data-testid="layout-tb-home"
      >
        <div ref={moveBox} className="flex max-w-full" style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }} data-testid="layout-tb-move-box">
        <div
          ref={barRef}
          data-edit-layout-bar=""
          data-edit-layout-toolbar=""
          role="toolbar"
          aria-label={i18nT('nav.layout_tb_aria')}
          aria-describedby={lineId}
          onKeyDown={onBarKey}
          onFocus={onBarFocus}
          className="pointer-events-auto flex max-w-full items-center gap-1 whitespace-nowrap rounded-xl border border-border bg-bg-elevated p-1.5 text-text shadow-2xl"
          data-testid="layout-toolbar"
        >
          <button
            type="button"
            data-tb=""
            aria-label={i18nT('nav.layout_tb_move')}
            aria-pressed={moving}
            // Checkpoint 116 (Muna): no hover tip on the grip; the keyboard
            // steps are its description for screen readers, not drawn.
            aria-describedby={gripHowId}
            onPointerDown={onGripPointerDown}
            onKeyDown={onGripKey}
            className={`flex h-8 w-5 shrink-0 cursor-grab items-center justify-center rounded-md border-none bg-transparent text-muted hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:cursor-grabbing ${moving ? 'bg-accent-subtle text-text ring-2 ring-accent' : ''}`}
            data-testid="layout-tb-move"
          >
            <GripVertical size={14} aria-hidden="true" />
          </button>
          <span id={gripHowId} className="sr-only" data-testid="layout-tb-move-how">{i18nT('nav.layout_tb_move_how')}</span>
          {/* The mode's name (NN/g "clearly named modes"; Apple "a title
              that identifies a task"). Text, not a control. */}
          <span id={modeId} className="shrink-0 px-1.5 text-[13px] font-medium text-text-strong" data-testid="layout-tb-mode">{i18nT('nav.layout_tb_mode')}</span>
          {sep}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Btn data-tb="" className="h-8 px-3" data-testid="layout-tb-template">
                <TemplateButtonLabel prefixed /><ChevronDown size={14} aria-hidden="true" />
              </Btn>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className={menuCls} onCloseAutoFocus={e => e.preventDefault()}>
              <TemplateMenuItems
                // Checkpoint 124: Layout based or Persona based (the band's main switch).
                templates={templatesFor(templateSet)}
                onApply={applyTemplate}
                onSaveAs={() => setNameOpen(true)}
                onReset={() => { hist.step(resetAll); notePickedReset(); announceLayout(i18nT('nav.layout_reset_done')) }}
              />
            </DropdownMenuContent>
          </DropdownMenu>
          <Btn ref={addRef} data-tb="" aria-haspopup="dialog" aria-expanded={addOpen} onClick={() => { setRemoved(null); setAddOpen(o => !o) }} className="h-8 px-3" data-testid="layout-tb-add">
            <Plus size={16} aria-hidden="true" />{i18nT('nav.layout_tb_add_item')}
          </Btn>
          {sep}
          <Btn data-tb="" aria-label={i18nT('nav.layout_tb_undo')} aria-keyshortcuts={`${IS_MAC ? 'Meta' : 'Control'}+Z`} aria-disabled={!hist.canUndo} {...tip.props(`${i18nT('nav.layout_tb_undo')} (${KEY_UNDO})`)} onClick={() => { setRemoved(null); hist.undo() }} className={iconBtn} data-testid="layout-tb-undo">
            <Undo2 size={16} aria-hidden="true" />
          </Btn>
          <Btn data-tb="" aria-label={i18nT('nav.layout_tb_redo')} aria-keyshortcuts={`Shift+${IS_MAC ? 'Meta' : 'Control'}+Z`} aria-disabled={!hist.canRedo} {...tip.props(`${i18nT('nav.layout_tb_redo')} (${KEY_REDO})`)} onClick={() => { setRemoved(null); hist.redo() }} className={iconBtn} data-testid="layout-tb-redo">
            <Redo2 size={16} aria-hidden="true" />
          </Btn>
          {sep}
          {/* Checkpoint 119 (edit-mode-title-toolbar-research.md): the keyboard
              steps in a button, its own group between dividers. */}
          <Popover open={keysOpen} onOpenChange={setKeysOpen}>
            <PopoverTrigger asChild>
              <Btn
                ref={keysRef}
                data-tb=""
                aria-label={i18nT('nav.layout_tb_show_keys')}
                {...tip.props(i18nT('nav.layout_tb_show_keys'))}
                onClick={() => tip.hide()}
                className={iconBtn}
                data-testid="layout-tb-keys"
              >
                <Keyboard size={16} aria-hidden="true" />
              </Btn>
            </PopoverTrigger>
            <PopoverContent side="top" className="w-[300px] text-[13px]" data-testid="layout-tb-keys-popover">
              {i18nT('nav.layout_tb_kbd_line')}
            </PopoverContent>
          </Popover>
          {sep}
          <Btn data-tb="" onClick={cancel} className="h-8 border-transparent px-3" data-testid="layout-tb-cancel">{i18nT('nav.layout_tb_cancel')}</Btn>
          <Btn data-tb="" primary onClick={save} className="h-8 px-3" data-testid="layout-tb-save">{i18nT('nav.layout_tb_save_layout')}</Btn>
        </div>
        </div>
        {/* The keyboard path, for screen readers (the toolbar's description).
            Checkpoint 114: one row, so it is no longer drawn under the bar. */}
        <span id={lineId} className="sr-only" data-testid="layout-tb-kbd-line">{i18nT('nav.layout_tb_kbd_line')}</span>
      </div>
      {/* Checkpoint 114: one Add window for 1a, 1b and 1c (add-window-research.md). */}
      {addOpen && <AddDialog zone={lastAddZone()} onAdd={(id, z) => moveInto(id, z, 'end')} onClose={() => { setAddOpen(false); requestAnimationFrame(() => addRef.current?.focus()) }} />}
      <Modal open={discardOpen} onClose={() => setDiscardOpen(false)} title={i18nT('nav.layout_tb_discard_title')} maxWidth={440}
        footer={<>
          <Btn autoFocus onClick={() => setDiscardOpen(false)} data-testid="layout-tb-keep">{i18nT('nav.layout_tb_keep')}</Btn>
          <Btn danger onClick={() => { setDiscardOpen(false); hist.discard(); writePickedTemplate(pickedOnOpen.current); leave() }} data-testid="layout-tb-discard">{i18nT('nav.layout_tb_discard')}</Btn>
        </>}>
        <p className="m-0 text-sm text-text">{i18nT('nav.layout_tb_discard_body')}</p>
      </Modal>
      <TemplateNameDialog
        title={i18nT('nav.layout_tb_save_layout_template')}
        open={nameOpen}
        taken={name => [i18nT(RESET_NAME_KEY), ...BUILTIN_TEMPLATES.map(t => i18nT(t.nameKey)), ...PERSONA_TEMPLATES.map(t => i18nT(t.nameKey)), ...saved.map(t => t.name)].some(n => n.toLowerCase() === name.toLowerCase())}
        onClose={() => setNameOpen(false)}
        onSave={name => {
          const next = [...saved, { name, layout: snapshotLayout() }]
          writeSavedTemplates(next); setSaved(next); setNameOpen(false)
          // The new template is the picked one now.
          notePicked(name)
          announceLayout(i18nT('nav.layout_tb_tpl_saved', { name }))
        }}
      />
    </OverlayPortal>
  )
}

function TemplateNameDialog({ open, taken, onClose, onSave, title = i18nT('nav.layout_tb_save_template') }: { open: boolean; taken: (name: string) => boolean; onClose: () => void; onSave: (name: string) => void; title?: string }) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const inputId = useId()
  const errId = useId()
  useEffect(() => { if (open) { setName(''); setError('') } }, [open])
  const submit = () => {
    const v = name.trim()
    if (!v) { setError(i18nT('nav.layout_tb_tpl_empty')); return }
    if (taken(v)) { setError(i18nT('nav.layout_tb_tpl_taken')); return }
    onSave(v)
  }
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth={400}
      footer={<>
        <Btn onClick={onClose}>{i18nT('nav.layout_tb_cancel')}</Btn>
        <Btn primary onClick={submit} data-testid="layout-tb-tpl-save">{i18nT('nav.layout_tb_tpl_save')}</Btn>
      </>}>
      <label htmlFor={inputId} className="mb-1.5 block text-[13px] text-text">{i18nT('nav.layout_tb_tpl_name')}</label>
      <input
        id={inputId}
        autoFocus
        autoComplete="off"
        maxLength={40}
        value={name}
        aria-invalid={!!error || undefined}
        aria-describedby={error ? errId : undefined}
        onChange={e => { setName(e.target.value); setError('') }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}
        className="h-9 w-full rounded-lg border border-border-strong bg-bg px-2.5 text-[13px] text-text-strong outline-none focus:border-accent"
        data-testid="layout-tb-tpl-name"
      />
      <div id={errId} aria-live="polite" className="mt-1.5 min-h-4 text-[12px] text-danger">{error}</div>
    </Modal>
  )
}

