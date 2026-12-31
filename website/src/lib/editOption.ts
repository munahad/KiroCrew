/**
 * Which Edit layout approach the prototype shows (design exploration).
 *
 * From the Nov 11 prototype review: three ways to edit the shell, compared in
 * one branch behind a switch rather than in separate branches.
 *   1. drag   — drag only, no Edit layout panel.
 *   2. panel  — the current in-place editing with the floating panel.
 *   3. preview — a separate edit mode on a small preview of the layout.
 *   4. toolbar — option 1 on the window, with a bottom toolbar (Add, Remove,
 *                Choose template, Undo, Redo, Cancel, Save) in place of its
 *                hint bar (checkpoint 86).
 *   5. quiet   — option 4 with a quiet look: the window looks as it does
 *                outside edit mode, the page is blurred behind a lock, and
 *                items show a handle only on hover or focus (checkpoint 87).
 *
 * Stored per browser so a reload keeps the option under review.
 */
import { useEffect, useState } from 'react'

import { safeGetItem, safeSetItem } from '../utils/safeStorage'

export type EditOption = 'drag' | 'panel' | 'preview' | 'toolbar' | 'quiet'
export const EDIT_OPTIONS: readonly EditOption[] = ['drag', 'panel', 'preview', 'toolbar', 'quiet']

/** Options 1 and 4 edit the real window the same way; only their bar differs. */
export const editsOnWindow = (o: EditOption) => o === 'drag' || o === 'toolbar' || o === 'quiet'
/** Options 4 and 5 show the bottom toolbar (checkpoint 115: 1a keeps its own bar). */
export const showsToolbar = (o: EditOption) => o === 'toolbar' || o === 'quiet'

/** Checkpoint 65 (note 36): option 2 moved to the band's "Older
 *  explorations" menu. The band's own switch shows these two. */
// Checkpoint 89: the three on-the-window options side by side (1a, 1b, 1c),
// then the preview (2).
// Checkpoint 115 (Muna): the band shows 1c only; 1a, 1b, 2 and Edit in a list
// fold into Older explorations, and still open as before from there.
export const MAIN_EDIT_OPTIONS: readonly EditOption[] = ['quiet']
export const OLDER_EDIT_OPTIONS: readonly EditOption[] = ['drag', 'toolbar', 'preview', 'panel']

const KEY = 'mc-layout-edit-option'
const EVENT = 'mc:layout-edit-option-changed'
const IN_TEST = import.meta.env?.MODE === 'test'
// Checkpoint 115: 1c is the default; the test runner keeps option 2, which
// the older tests were written against.
const DEFAULT: EditOption = IN_TEST ? 'panel' : 'quiet'
/** Checkpoint 115 (was note 36): a stored pick in either list is kept, so an
 *  older saved option still opens; only an unknown value falls back to 1c. */
export function dropOlderStoredOption(): void {
  const v = safeGetItem(KEY)
  if (v !== null && !([...MAIN_EDIT_OPTIONS, ...OLDER_EDIT_OPTIONS] as readonly unknown[]).includes(v)) safeSetItem(KEY, 'quiet')
}
if (!IN_TEST && typeof window !== 'undefined') dropOlderStoredOption()

const isEditOption = (v: unknown): v is EditOption => (EDIT_OPTIONS as readonly unknown[]).includes(v)

/* ── Checkpoint 124 (Muna): the band's main switch is "Layout based" or
   "Persona based". Both are 1c's edit mode (option 'quiet'); only the Layout
   menu's templates differ. ── */
export type TemplateSet = 'layout' | 'persona'
export const TEMPLATE_SETS: readonly TemplateSet[] = ['layout', 'persona']
const SET_KEY = 'mc-layout-template-set'
const SET_EVENT = 'mc:layout-template-set-changed'
export function readTemplateSet(): TemplateSet {
  return safeGetItem(SET_KEY) === 'persona' ? 'persona' : 'layout'
}
export function setTemplateSet(set: TemplateSet): void {
  if (set === readTemplateSet()) return
  safeSetItem(SET_KEY, set)
  window.dispatchEvent(new Event(SET_EVENT))
}
export function useTemplateSet(): TemplateSet {
  const [v, setV] = useState(readTemplateSet)
  useEffect(() => {
    const sync = () => setV(readTemplateSet())
    window.addEventListener(SET_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(SET_EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])
  return v
}

export function readEditOption(): EditOption {
  const v = safeGetItem(KEY)
  return isEditOption(v) ? v : DEFAULT
}

export function setEditOption(option: EditOption): void {
  if (option === readEditOption()) return
  safeSetItem(KEY, option)
  window.dispatchEvent(new Event(EVENT))
}

/**
 * An editor that must ask before the band switches away from it (option 3
 * edits the layout live and asks "Keep your changes?"). The guard returns
 * true when it took over: it calls `proceed` itself once the person chose.
 */
type LeaveGuard = (proceed: () => void) => boolean
let leaveGuard: LeaveGuard | null = null

export function setEditOptionGuard(guard: LeaveGuard | null): void {
  leaveGuard = guard
}

/** The band's switch: asks the open editor first, then switches. */
export function requestEditOption(option: EditOption): void {
  if (option === readEditOption()) return
  if (leaveGuard?.(() => setEditOption(option))) return
  setEditOption(option)
}

export function useEditOption(): EditOption {
  const [option, setOption] = useState(readEditOption)
  useEffect(() => {
    const sync = () => setOption(readEditOption())
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return option
}

/**
 * Which drag grid the prototype shows, compared from the same band:
 *   drafting — neutral graph-paper lines in the theme's text colour.
 *   minimal  — thin accent-colour lines, the earlier look, drawn as a full grid.
 */
export type GridStyle = 'drafting' | 'minimal'
export const GRID_STYLES: readonly GridStyle[] = ['drafting', 'minimal']

const GRID_KEY = 'mc-layout-grid-style'
const GRID_EVENT = 'mc:layout-grid-style-changed'

export function readGridStyle(): GridStyle {
  return safeGetItem(GRID_KEY) === 'minimal' ? 'minimal' : 'drafting'
}

export function setGridStyle(style: GridStyle): void {
  if (style === readGridStyle()) return
  safeSetItem(GRID_KEY, style)
  window.dispatchEvent(new Event(GRID_EVENT))
}

export function useGridStyle(): GridStyle {
  const [style, setStyle] = useState(readGridStyle)
  const option = useEditOption()
  const panelStyle = usePanelStyle()
  useEffect(() => {
    const sync = () => setStyle(readGridStyle())
    window.addEventListener(GRID_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(GRID_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  // The Grid switch belongs to option 1 (the band hides it for 2 and 3), so
  // option 2 always draws the drafting grid and its dashed outlines: a Minimal
  // choice left over from option 1 would otherwise hide the editable areas.
  // Tiles uses the minimal look on the canvas: no grid, just the landing
  // line and the space the item takes (its area outlines stay, see layoutZones).
  // With Tiles off (TILES_ENABLED), option 2 always follows List: drafting.
  // Option 5 is quiet: always the gridless look.
  if (option === 'quiet') return 'minimal'
  return option === 'panel' ? (panelStyle === 'tiles' ? 'minimal' : 'drafting') : style
}

/** The stored Grid choice, for the band's own switch. */
export function useGridChoice(): GridStyle {
  const [style, setStyle] = useState(readGridStyle)
  useEffect(() => {
    const sync = () => setStyle(readGridStyle())
    window.addEventListener(GRID_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(GRID_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return style
}

/**
 * How the option 2 panel shows its items, compared from the same band:
 *   all     — everything listed up front (the current panel).
 *   gradual — fewer options at first, more revealed as the person uses it.
 */
export type DisclosureStyle = 'all' | 'gradual'
export const DISCLOSURE_STYLES: readonly DisclosureStyle[] = ['all', 'gradual']

const DISCLOSURE_KEY = 'mc-layout-disclosure'
const DISCLOSURE_EVENT = 'mc:layout-disclosure-changed'

/** Checkpoint 57 (note 17): option 2 always reveals gradually, so the band's
 *  Reveal switch is gone and a stored 'all' no longer applies. The store and
 *  its band switch stay behind this flag, like TILES_ENABLED, in case
 *  review brings it back. */
export const REVEAL_SWITCH = false

export function readDisclosure(): DisclosureStyle {
  if (!REVEAL_SWITCH) return 'gradual'
  return safeGetItem(DISCLOSURE_KEY) === 'gradual' ? 'gradual' : 'all'
}

export function setDisclosure(style: DisclosureStyle): void {
  if (style === readDisclosure()) return
  safeSetItem(DISCLOSURE_KEY, style)
  window.dispatchEvent(new Event(DISCLOSURE_EVENT))
}

export function useDisclosure(): DisclosureStyle {
  const [style, setStyle] = useState(readDisclosure)
  useEffect(() => {
    const sync = () => setStyle(readDisclosure())
    window.addEventListener(DISCLOSURE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(DISCLOSURE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return style
}

/* ── How many columns the option 2 list has (prototype band, checkpoint 57) ──
 *   2 — Built in | Yours, each with the place sections inside (as before).
 *   3 — Top bar | Sidebar | Bottom bar, one column per place, no Built in /
 *       Yours split; each ends with its own "Add an item". */
export type PanelColumns = '2' | '3'
export const PANEL_COLUMNS: readonly PanelColumns[] = ['2', '3']

const COLUMNS_KEY = 'mc-layout-panel-columns'
const COLUMNS_EVENT = 'mc:layout-panel-columns-changed'

export function readPanelColumns(): PanelColumns {
  return safeGetItem(COLUMNS_KEY) === '3' ? '3' : '2'
}

export function setPanelColumns(n: PanelColumns): void {
  if (n === readPanelColumns()) return
  safeSetItem(COLUMNS_KEY, n)
  window.dispatchEvent(new Event(COLUMNS_EVENT))
}

export function usePanelColumns(): PanelColumns {
  const [n, setN] = useState(readPanelColumns)
  useEffect(() => {
    const sync = () => setN(readPanelColumns())
    window.addEventListener(COLUMNS_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(COLUMNS_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return n
}

/* ── How the option 2 panel lays out its items (prototype band) ── */

/**
 *   list  — the panel as built: rows in Built in and Yours columns.
 *   tiles — Sketch's Customize Toolbar: a bigger panel of icon tiles,
 *           grouped by where each item sits, with one Show setting.
 */
export type PanelStyle = 'list' | 'tiles'
export const PANEL_STYLES: readonly PanelStyle[] = ['list', 'tiles']

const PANEL_STYLE_KEY = 'mc-layout-panel-style'
const PANEL_STYLE_EVENT = 'mc:layout-panel-style-changed'

/** Round 1: option 2 is the list only (Molly found a panel and a canvas to
 *  edit in two places confusing), so Tiles is switched off. Its code stays;
 *  while this is false a stored 'tiles' choice reads as 'list' everywhere
 *  (the panel, the grid style, the canvas drop lines), so it cannot apply. */
export const TILES_ENABLED = false

export function readPanelStyle(): PanelStyle {
  return TILES_ENABLED && safeGetItem(PANEL_STYLE_KEY) === 'tiles' ? 'tiles' : 'list'
}

export function setPanelStyle(style: PanelStyle): void {
  if (style === readPanelStyle()) return
  safeSetItem(PANEL_STYLE_KEY, style)
  window.dispatchEvent(new Event(PANEL_STYLE_EVENT))
}

export function usePanelStyle(): PanelStyle {
  const [style, setStyle] = useState(readPanelStyle)
  useEffect(() => {
    const sync = () => setStyle(readPanelStyle())
    window.addEventListener(PANEL_STYLE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(PANEL_STYLE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return style
}

/** True while option 2 shows its Tiles panel: its drags mark the landing
 *  spot with a purple line, on the canvas and in the panel alike. */
export function useTilesPanel(): boolean {
  const option = useEditOption()
  const style = usePanelStyle()
  return option === 'panel' && style === 'tiles'
}

/* ── Recently removed items (the Gradual picker lists them first) ── */

const RECENT_KEY = 'mc-layout-recently-removed'
const RECENT_MAX = 20

/** Ids removed from the layout, newest first. */
export function readRecentlyRemoved(): string[] {
  try {
    const v = JSON.parse(safeGetItem(RECENT_KEY) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** Remember that `id` was just removed from the layout. */
export function noteRemoved(id: string): void {
  safeSetItem(RECENT_KEY, JSON.stringify([id, ...readRecentlyRemoved().filter(x => x !== id)].slice(0, RECENT_MAX)))
}

/* ── Option 3's side panel (prototype band, checkpoint 59, note 29) ── */

/**
 *   palette — the drawing is the only place items are placed or moved;
 *             beside it, a palette of the items that are not shown.
 *   list    — the list of every item beside the drawing (as before).
 */
export type PreviewSide = 'palette' | 'list'
export const PREVIEW_SIDES: readonly PreviewSide[] = ['palette', 'list']

const PREVIEW_SIDE_KEY = 'mc-layout-preview-side'
const PREVIEW_SIDE_EVENT = 'mc:layout-preview-side-changed'

export function readPreviewSide(): PreviewSide {
  return safeGetItem(PREVIEW_SIDE_KEY) === 'list' ? 'list' : 'palette'
}

export function setPreviewSide(side: PreviewSide): void {
  if (side === readPreviewSide()) return
  safeSetItem(PREVIEW_SIDE_KEY, side)
  window.dispatchEvent(new Event(PREVIEW_SIDE_EVENT))
}

export function usePreviewSide(): PreviewSide {
  const [side, setSide] = useState(readPreviewSide)
  useEffect(() => {
    const sync = () => setSide(readPreviewSide())
    window.addEventListener(PREVIEW_SIDE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(PREVIEW_SIDE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return side
}

/* ── Option 4's keyboard help (prototype band, checkpoint 86) ──
 *   under — the keyboard line under the toolbar, always shown.
 *   icon  — behind a "?" button in the toolbar, in a small popover.
 *   sheet — a "?" button (and the ? key) open a keyboard help sheet, and a
 *           short hint shows beside an item when keyboard focus lands on it.
 *   none  — not shown (screen readers still hear each item's hint).
 */
export type KbdHelp = 'under' | 'icon' | 'sheet' | 'none'
export const KBD_HELPS: readonly KbdHelp[] = ['under', 'icon', 'sheet', 'none']
const KBD_HELP_KEY = 'mc-layout-kbd-help'
const KBD_HELP_EVENT = 'mc:layout-kbd-help-changed'

/** Checkpoint 88: always "under" (Muna's pick). The other styles stay in the
 *  code; a stored choice from the old test switch is ignored. */
export function readKbdHelp(): KbdHelp {
  return 'under'
}

export function setKbdHelp(v: KbdHelp): void {
  if (v === readKbdHelp()) return
  safeSetItem(KBD_HELP_KEY, v)
  window.dispatchEvent(new Event(KBD_HELP_EVENT))
}

export function useKbdHelp(): KbdHelp {
  const [v, setV] = useState(readKbdHelp)
  useEffect(() => {
    const sync = () => setV(readKbdHelp())
    window.addEventListener(KBD_HELP_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(KBD_HELP_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return v
}

/* ── Edit theme for options 1a, 1b, 1c (prototype band, checkpoint 91) ──
 * Muna wants the three on-the-window options shown in dark mode. While one
 * of them edits, the window turns dark (or light, from the band's Theme
 * switch); leaving edit mode puts back the theme the person had.
 */
export type EditTheme = 'dark' | 'light'
export const EDIT_THEMES: readonly EditTheme[] = ['dark', 'light']
const EDIT_THEME_KEY = 'mc-layout-edit-theme'
const EDIT_THEME_EVENT = 'mc:layout-edit-theme-changed'
/** The options the edit theme applies to: 1a, 1b and 1c. */
export const usesEditTheme = (o: EditOption) => o === 'drag' || o === 'toolbar' || o === 'quiet'

export function readEditTheme(): EditTheme {
  return safeGetItem(EDIT_THEME_KEY) === 'light' ? 'light' : 'dark'
}

export function setEditTheme(v: EditTheme): void {
  if (v === readEditTheme()) return
  safeSetItem(EDIT_THEME_KEY, v)
  window.dispatchEvent(new Event(EDIT_THEME_EVENT))
}

export function useEditTheme(): EditTheme {
  const [v, setV] = useState(readEditTheme)
  useEffect(() => {
    const sync = () => setV(readEditTheme())
    window.addEventListener(EDIT_THEME_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EDIT_THEME_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  return v
}
