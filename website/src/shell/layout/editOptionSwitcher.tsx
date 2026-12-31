/**
 * Prototype switches (design exploration, not product UI): which Edit layout
 * approach to show, and which drag grid.
 *
 * A band ABOVE the app, in normal flow, so it pushes the whole shell down and
 * never covers any of it. It deliberately does not use Crew's tokens, font or
 * controls: reviewers must read it as a tool around the prototype, not as part
 * of the interface under review. Its fixed neutral palette reads the same on
 * every Crew theme for the same reason.
 *
 * Each segmented control is a native radio group (arrow keys move between
 * options, one tab stop), styled as segments.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useOptionalTheme, type ModePreference } from '../../hooks/useTheme'
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom'

import { i18nT } from '../../i18n/t'
import { CHROME_LOOKS, PROTOTYPE_TWO_PANELS_PATH, setChromeLook, useChromeLook } from '../../lib/chromeLook'
import { EDIT_MOTIONS, SHOW_MOTION_SWITCH, setEditMotion, useEditMotion } from './editMotion'
import { useLayoutEditing } from '../../lib/shellLayout'
import { OPEN_RAIL_CUSTOMIZE_EVENT } from '../nav/railSettingsFlyout'
import {
  DISCLOSURE_STYLES, GRID_STYLES, MAIN_EDIT_OPTIONS, OLDER_EDIT_OPTIONS, type EditOption, PANEL_COLUMNS, PANEL_STYLES, REVEAL_SWITCH, TILES_ENABLED, requestEditOption, setDisclosure, setGridStyle,
  EDIT_THEMES, TEMPLATE_SETS, type TemplateSet, setEditTheme, setTemplateSet, useEditTheme, useTemplateSet, usesEditTheme, PREVIEW_SIDES, setPanelColumns, setPanelStyle, setPreviewSide, useDisclosure, useEditOption, useGridChoice, usePanelColumns, usePanelStyle, usePreviewSide,
} from '../../lib/editOption'

// Prototype-tool palette, intentionally outside the theme (see above).
const INK = '#262626'
const BAND = '#d9d9d9'

function Segments<T extends string>({ label, options, value, onChange, labelOf }: {
  label: string
  options: readonly T[]
  value: T
  onChange: (v: T) => void
  labelOf: (v: T) => string
}) {
  const id = useId()
  return (
    <div className="flex items-center gap-2">
      <span id={id} className="text-[11px] font-semibold uppercase tracking-wider">{label}</span>
      <div role="radiogroup" aria-labelledby={id} className="flex overflow-hidden rounded-md" style={{ border: `1.5px solid ${INK}` }}>
        {options.map((o, i) => {
          const on = o === value
          return (
            <label
              key={o}
              className="relative flex cursor-pointer items-center px-3 py-0.5 text-[12px] font-medium focus-within:outline focus-within:outline-2 focus-within:-outline-offset-4"
              style={{
                background: on ? INK : 'transparent',
                color: on ? BAND : INK,
                borderLeft: i ? `1.5px solid ${INK}` : undefined,
                outlineColor: on ? BAND : INK,
              }}
            >
              <input
                type="radio"
                name={id}
                value={o}
                checked={on}
                onChange={() => onChange(o)}
                aria-label={labelOf(o)}
                className="sr-only"
              />
              {labelOf(o)}
            </label>
          )
        })}
      </div>
    </div>
  )
}

const OPTION_KEY = { drag: 'nav.layout_option_drag', panel: 'nav.layout_option_panel', preview: 'nav.layout_option_preview', toolbar: 'nav.layout_option_toolbar', quiet: 'nav.layout_option_quiet' } as const
/** Checkpoint 124: the main switch's two template sets (Muna's words). */
const SET_KEY = { layout: 'nav.layout_set_layout', persona: 'nav.layout_set_persona' } as const
/** Checkpoint 125: the band's frame looks, Muna's picks from
 *  docs/frame-label-names-research.md. Ids stay so saved choices load. */
const FRAME_KEY = { current: 'nav.layout_frame_blended', 'a-lighter': 'nav.layout_frame_light', 'a-darker': 'nav.layout_frame_dark' } as const
const EDIT_THEME_KEY = { dark: 'nav.layout_edit_theme_dark', light: 'nav.layout_edit_theme_light' } as const
const EDIT_MOTION_KEY = { subtle: 'nav.layout_edit_motion_subtle', clear: 'nav.layout_edit_motion_clear' } as const
const GRID_KEY = { drafting: 'nav.layout_grid_drafting', minimal: 'nav.layout_grid_minimal' } as const
const DISCLOSURE_KEY = { all: 'nav.layout_disclosure_all', gradual: 'nav.layout_disclosure_gradual' } as const
const PANEL_STYLE_KEY = { list: 'nav.layout_panel_style_list', tiles: 'nav.layout_panel_style_tiles' } as const

/** The page the user was on before opening the sample page, so a second
 *  click goes back there (note 13). Kept for the tab's life; a fresh load
 *  straight onto the sample page goes back to the start page. */
let pageBeforeSample: string | null = null

/** Checkpoint 64 (note 13): an on/off switch. Off, it opens the sample page;
 *  on (while that page shows), it reads as selected, like the chosen chrome
 *  segment, and a click returns to the page before. */
function TwoPanelsLink() {
  const navigate = useNavigate()
  const location = useLocation()
  const on = location.pathname === PROTOTYPE_TWO_PANELS_PATH
  const toggle = () => {
    if (on) {
      navigate(pageBeforeSample ?? '/')
      pageBeforeSample = null
    } else {
      pageBeforeSample = location.pathname + location.search + location.hash
      navigate(PROTOTYPE_TWO_PANELS_PATH)
    }
  }
  return (
    <button
      type="button"
      data-testid="prototype-two-panels-link"
      aria-pressed={on}
      onClick={toggle}
      // Note 32: the ring is drawn inside the button, like the segments', so
      // it shows on the dark fill while selected.
      className="whitespace-nowrap rounded-md px-3 py-0.5 text-[12px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4"
      style={{ border: `1.5px solid ${INK}`, outlineColor: on ? BAND : INK, background: on ? INK : 'transparent', color: on ? BAND : INK }}
    >
      {i18nT('nav.prototype_two_panels_link')}
    </button>
  )
}

/** Note 36: a small menu button at the band's end with the options no longer
 *  under review. A WAI-ARIA menu button: Enter, Space or Down opens it with
 *  focus on the first item; Up, Down, Home and End move; Escape or Tab closes
 *  and returns focus to the button. Neutral band styling, never wrapping. */
function OlderExplorations({ value, labelOf }: { value: EditOption; labelOf: (o: EditOption) => string }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]
  useEffect(() => { if (open) requestAnimationFrame(() => items()[0]?.focus()) }, [open])
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      if (!menu.current?.contains(t) && !btn.current?.contains(t)) setOpen(false)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [open])
  const close = () => { setOpen(false); btn.current?.focus() }
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = items()
    const i = list.indexOf(document.activeElement as HTMLElement)
    const to = e.key === 'ArrowDown' ? (i + 1) % list.length : e.key === 'ArrowUp' ? (i - 1 + list.length) % list.length : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1
    if (to >= 0) { e.preventDefault(); list[to]?.focus(); return }
    // Escape here must not also leave edit mode.
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); close() }
  }
  const on = OLDER_EDIT_OPTIONS.includes(value)
  const name = i18nT('nav.layout_older_explorations')
  return (
    <div className="relative shrink-0">
      <button
        ref={btn}
        type="button"
        data-testid="older-explorations"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true) } }}
        className="flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-0.5 text-[12px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4"
        style={{ border: `1.5px solid ${INK}`, background: on ? INK : 'transparent', color: on ? BAND : INK, outlineColor: on ? BAND : INK }}
      >
        {/* Checkpoint 116: the open older option is named on the button. */}
        {on ? i18nT('nav.layout_older_explorations_on', { name: labelOf(value) }) : name}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={name}
          tabIndex={-1}
          onKeyDown={onMenuKey}
          data-testid="older-explorations-menu"
          className="absolute right-0 top-full z-[95] mt-1 flex min-w-[200px] flex-col rounded-md p-1"
          style={{ background: BAND, color: INK, border: `1.5px solid ${INK}` }}
        >
          {OLDER_EDIT_OPTIONS.map(o => (
            <button
              key={o}
              type="button"
              role="menuitemradio"
              aria-checked={o === value}
              tabIndex={-1}
              onClick={() => { setOpen(false); requestEditOption(o); btn.current?.focus() }}
              className="flex items-center gap-2 whitespace-nowrap rounded px-2 py-1 text-left text-[12px] font-medium hover:bg-black/10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2"
              style={{ outlineColor: INK }}
            >
              <span aria-hidden="true" className="w-3">{o === value ? '✓' : ''}</span>
              {labelOf(o)}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

const PREVIEW_SIDE_KEY = { palette: 'nav.layout_preview_side_palette', list: 'nav.layout_preview_side_list' } as const


/** While `on`, the window shows `mode`; after, the person's own theme
 *  preference comes back (checkpoint 91). */
function useEditThemeApplied(on: boolean, mode: 'dark' | 'light'): void {
  const theme = useOptionalTheme()
  const before = useRef<ModePreference | null>(null)
  const setTheme = theme?.setTheme
  useEffect(() => {
    if (!setTheme) return
    if (on) {
      if (before.current === null) before.current = theme.preference
      if (theme.theme !== mode || theme.preference !== mode) setTheme(mode)
    } else if (before.current !== null) {
      const back = before.current
      before.current = null
      setTheme(back)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, mode, setTheme])
}

export function EditOptionSwitcher() {
  const editing = useLayoutEditing()
  const option = useEditOption()
  const grid = useGridChoice()
  const disclosure = useDisclosure()
  const columns = usePanelColumns()
  const panelStyle = usePanelStyle()
  const previewSide = usePreviewSide()
  const inRouter = useInRouterContext()
  const editTheme = useEditTheme()
  const motion = useEditMotion()
  const chromeLook = useChromeLook()
  const templateSet = useTemplateSet()
  useEditThemeApplied(editing && usesEditTheme(option), editTheme)
  const band = { background: BAND, color: INK, borderBottom: `1px solid ${INK}` }
  // Checkpoint 58: outside edit mode the band compares chrome treatments
  // (Current | A, Shared frame); in edit mode it shows only the Edit layout
  // switches, as before.
  if (!editing) {
    return (
      <div
        data-testid="edit-option-switcher"
        className="relative z-[90] flex h-9 shrink-0 items-center justify-center gap-6 whitespace-nowrap px-3 font-mono"
        style={band}
      >
        {/* Checkpoint 119 (Muna): the three frame looks first (lib/chromeLook.ts).
            Settings > Display > Frame shows the same three (checkpoint 125). */}
        <Segments label={i18nT('nav.layout_frame_label')} options={CHROME_LOOKS} value={chromeLook} onChange={setChromeLook} labelOf={l => i18nT(FRAME_KEY[l])} />
        {/* A sample page with its own side panel, drawn inside the person's
            own layout (pages/prototypeSidePanelPage.tsx). */}
        {inRouter && <TwoPanelsLink />}
        {/* Checkpoint 101: pick the motion before opening Edit layout.
            Checkpoint 113: hidden for now (SHOW_MOTION_SWITCH). */}
        {SHOW_MOTION_SWITCH && <Segments label={i18nT('nav.layout_edit_motion_label')} options={EDIT_MOTIONS} value={motion} onChange={setEditMotion} labelOf={m => i18nT(EDIT_MOTION_KEY[m])} />}
        {/* Checkpoint 97: the Default layout is production's frame, whose
            Account & Settings opens Settings (no You menu). This prototype
            button opens Edit layout from every layout, by mouse or keyboard. */}
        <button
          type="button"
          data-testid="prototype-edit-layout"
          onClick={() => window.dispatchEvent(new Event(OPEN_RAIL_CUSTOMIZE_EVENT))}
          className="whitespace-nowrap rounded-md px-3 py-0.5 text-[12px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4"
          style={{ border: `1.5px solid ${INK}`, outlineColor: INK, background: 'transparent', color: INK }}
        >
          {i18nT('nav.rail_customize_title')}
        </button>
      </div>
    )
  }
  return (
    <div
      data-testid="edit-option-switcher"
      // Checkpoint 86: option 4's extra switch needs the room of a tighter gap.
      className={`relative z-[90] flex h-9 shrink-0 items-center justify-center ${option === 'toolbar' || option === 'quiet' ? 'gap-3' : 'gap-6'} whitespace-nowrap px-3 font-mono`}
      style={band}
    >
      {/* Note 36: options 1 and 3 here (numbers kept); option 2 is under
          Older explorations at the band's end. Checkpoint 86 adds option 4,
          which keeps option 1's grid choice (its Grid switch shows on 1). */}
      {/* Checkpoint 124 (Muna): "Layout based" and "Persona based" in place of
          1c. Both are 1c's edit mode; only the Layout menu's templates differ.
          Neither is marked while an older option is open. */}
      <Segments
        label={i18nT('nav.layout_option_label')}
        options={TEMPLATE_SETS}
        value={(MAIN_EDIT_OPTIONS.includes(option) ? templateSet : '') as TemplateSet}
        onChange={s => { setTemplateSet(s); requestEditOption('quiet') }}
        labelOf={s => i18nT(SET_KEY[s])}
      />
      {/* The second switch belongs to the option under review: the panel
          compares how it reveals its items, drag only compares grids, and
          the preview (its own drawing, no grid) has none. */}
      {/* Option 2 compared two panels: List (rows) and Tiles (Sketch's
          Customize Toolbar). Round 1: List only, so the Panel switch is
          off (TILES_ENABLED in lib/editOption.ts). Checkpoint 57: Reveal is
          off too (REVEAL_SWITCH; always Gradual), and Columns compares a 2-column list (Built in
          | Yours) with a 3-column one (Top bar | Sidebar | Bottom bar). */}
      {TILES_ENABLED && option === 'panel' && <Segments label={i18nT('nav.layout_panel_style_label')} options={PANEL_STYLES} value={panelStyle} onChange={setPanelStyle} labelOf={p => i18nT(PANEL_STYLE_KEY[p])} />}
      {REVEAL_SWITCH && option === 'panel' && panelStyle === 'list' && <Segments label={i18nT('nav.layout_disclosure_label')} options={DISCLOSURE_STYLES} value={disclosure} onChange={setDisclosure} labelOf={d => i18nT(DISCLOSURE_KEY[d])} />}
      {option === 'panel' && panelStyle === 'list' && <Segments label={i18nT('nav.layout_columns_label')} options={PANEL_COLUMNS} value={columns} onChange={setPanelColumns} labelOf={n => n} />}
      {/* Checkpoint 59 (note 29): option 3 compares a palette of the items not
          shown (the drawing is the only place to move items) with its list. */}
      {option === 'preview' && <Segments label={i18nT('nav.layout_preview_side_label')} options={PREVIEW_SIDES} value={previewSide} onChange={setPreviewSide} labelOf={s => i18nT(PREVIEW_SIDE_KEY[s])} />}
      {option === 'drag' && <Segments label={i18nT('nav.layout_grid_label')} options={GRID_STYLES} value={grid} onChange={setGridStyle} labelOf={g => i18nT(GRID_KEY[g])} />}
      {/* Checkpoint 88: Muna chose "Under the toolbar", so the keyboard-help
          test switch is gone; options 4 and 5 always show the line. */}
      {/* Checkpoint 91: 1a, 1b and 1c open dark; this switch shows them light. */}
      {usesEditTheme(option) && <Segments label={i18nT('nav.layout_edit_theme_label')} options={EDIT_THEMES} value={editTheme} onChange={setEditTheme} labelOf={t => i18nT(EDIT_THEME_KEY[t])} />}
      {/* Checkpoint 101: how edit mode opens and closes (editMotion.ts).
          Checkpoint 113: hidden for now (SHOW_MOTION_SWITCH). */}
      {SHOW_MOTION_SWITCH && usesEditTheme(option) && <Segments label={i18nT('nav.layout_edit_motion_label')} options={EDIT_MOTIONS} value={motion} onChange={setEditMotion} labelOf={m => i18nT(EDIT_MOTION_KEY[m])} />}
      <OlderExplorations value={option} labelOf={o => i18nT(OPTION_KEY[o as keyof typeof OPTION_KEY])} />
    </div>
  )
}
