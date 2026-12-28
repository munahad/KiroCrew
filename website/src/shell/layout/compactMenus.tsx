/**
 * Checkpoint 100 (Muna): the Compact template's group buttons and icon tips
 * (docs/compact-template-spec.md, section 5).
 *
 * - Automations and Apps hold pages: a disclosure button (aria-expanded,
 *   aria-controls) that opens a list of links (APG disclosure navigation,
 *   not role="menu"). Escape or a press outside closes it; Escape puts focus
 *   back on the button.
 * - Tools holds actions (Terminal, Focus mode, Crew Board): a menu button
 *   (Radix dropdown, aria-haspopup="menu").
 * - Each button: its icon, a small caret, and its name as aria-label. Rows
 *   show icon and text. The button looks selected while a page it holds is
 *   on screen; that row carries aria-current="page".
 * - A member shows only while it is not placed elsewhere and can be drawn.
 * - BarIconTips: in Compact, every icon in the top bar shows its name on
 *   hover and on keyboard focus after 0.5 s. Escape hides it; the pointer can
 *   move onto it (WCAG 1.4.13).
 */
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ChevronDown } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'

import { OverlayPortal } from '../../components/overlayRoot'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../../components/ui/dropdown-menu'
import { GROUP_MENU_MEMBERS, MENU_TOOLS, readShellPlacement, useLayoutEditing, useShellPlacement, zoneOf } from '../../lib/shellLayout'
import { columnIdsOf } from '../../lib/sidebarGrid'
import type { AppShell } from '../appShell'
import { useBarItemActions } from './barItems'
import { readSidebarGroups } from './keyboardMove'
import { readPickedName } from './pickedTemplate'
import { i18nT } from '../../i18n/t'

const BTN = 'inline-flex items-center gap-0.5 shrink-0 rounded-md border-none text-[12px] h-7 pl-2 pr-1'

/** The members `group` shows now. */
function useMembers(group: string, shell: AppShell): string[] {
  useShellPlacement()
  const { drawable } = useBarItemActions(shell)
  const placement = readShellPlacement()
  const onSidebar = new Set(columnIdsOf(readSidebarGroups()))
  return (GROUP_MENU_MEMBERS[group] ?? []).filter(id => drawable(id) && zoneOf(id, placement, onSidebar.has(id)) === null)
}

export function GroupMenuButton({ id, shell }: { id: string; shell: AppShell }) {
  const editing = useLayoutEditing()
  const { meta, act, pressed } = useBarItemActions(shell)
  const members = useMembers(id, shell)
  const m = meta(id, 14)
  const navigate = useNavigate()
  useLocation()
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const lit = members.some(x => pressed(x))
  const focusFirst = useRef(false)
  // Once the list is placed (it is hidden until then), the first link.
  useEffect(() => {
    if (!open || !pos || !focusFirst.current) return
    focusFirst.current = false
    list.current?.querySelector<HTMLElement>('a')?.focus()
  }, [open, pos])
  useEffect(() => { if (editing) setOpen(false) }, [editing])
  useEffect(() => {
    if (!open) { setPos(null); return }
    const r = btn.current?.getBoundingClientRect()
    if (r) setPos({ left: Math.min(r.left, window.innerWidth - 228), top: r.bottom + 4 })
    const away = (e: PointerEvent) => { const t = e.target as Node; if (!list.current?.contains(t) && !btn.current?.contains(t)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus() } }
    window.addEventListener('pointerdown', away, true)
    window.addEventListener('keydown', esc, true)
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true) }
  }, [open])
  if (!m) return null
  const cls = `${BTN} ${editing ? 'pointer-events-none bg-transparent text-text' : `cursor-pointer ${lit || open ? 'text-text bg-bg-hover' : 'bg-transparent text-muted hover:text-text hover:bg-bg-hover'}`}`
  const face: ReactNode = <>
    <span className="w-3.5 h-3.5 flex items-center justify-center">{m.icon}</span>
    <ChevronDown size={11} aria-hidden="true" className="opacity-70" />
  </>
  const row = 'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-text no-underline hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent'

  // Tools: actions, so a menu button.
  if (id === MENU_TOOLS) return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={editing}>
        <button type="button" aria-label={m.label} data-testid={`group-menu-${id}`} className={cls}>{face}</button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[200px]">
        {members.map(x => {
          const xm = meta(x, 16)
          return xm && (
            <DropdownMenuItem key={x} onSelect={() => act(x)} data-testid={`group-menu-row-${x}`}>
              <span className="flex w-4 shrink-0 justify-center text-muted">{xm.icon}</span>{xm.label}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  // Automations, Apps: pages, so a disclosure with links.
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={m.label}
        aria-expanded={open}
        aria-controls={listId}
        data-testid={`group-menu-${id}`}
        // A keyboard press (detail 0) moves focus to the first link: the list
        // is drawn in the overlay layer, so it is not next in the Tab order.
        onClick={editing ? undefined : e => { focusFirst.current = e.detail === 0 && !open; setOpen(!open) }}
        className={cls}
      >
        {face}
      </button>
      {open && (
        <OverlayPortal>
          <div
            ref={list}
            id={listId}
            // Tab past the last link, or Shift+Tab before the first, closes
            // the list and goes back to the button.
            onKeyDown={e => {
              if (e.key !== 'Tab') return
              const links = [...(list.current?.querySelectorAll<HTMLElement>('a') ?? [])]
              const i = links.indexOf(document.activeElement as HTMLElement)
              if ((e.shiftKey && i <= 0) || (!e.shiftKey && i === links.length - 1)) { e.preventDefault(); setOpen(false); btn.current?.focus() }
            }}
            data-testid={`group-menu-list-${id}`}
            className="fixed z-[90] w-[220px] rounded-xl border border-border bg-bg-elevated p-1 shadow-2xl"
            style={pos ?? { visibility: 'hidden' }}
          >
            <ul className="m-0 list-none p-0" aria-label={m.label}>
              {members.map(x => {
                const xm = meta(x, 16)
                if (!xm) return null
                const here = pressed(x)
                return (
                  <li key={x}>
                    <a
                      href={xm.path ?? '#'}
                      aria-current={here ? 'page' : undefined}
                      data-testid={`group-menu-row-${x}`}
                      onClick={e => { e.preventDefault(); setOpen(false); if (xm.path) navigate(xm.path); else act(x) }}
                      className={`${row} ${here ? 'bg-bg-hover font-medium' : ''}`}
                    >
                      <span className="flex w-4 shrink-0 justify-center text-muted">{xm.icon}</span>{xm.label}
                    </a>
                  </li>
                )
              })}
            </ul>
          </div>
        </OverlayPortal>
      )}
    </>
  )
}

/** Whether the Compact template is the one picked. */
export function useCompactPicked(): boolean {
  const [on, setOn] = useState(() => readPickedName() === i18nT('nav.layout_tb_tpl_compact'))
  useEffect(() => {
    const sync = () => setOn(readPickedName() === i18nT('nav.layout_tb_tpl_compact'))
    window.addEventListener('mc:layout-template-picked', sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener('mc:layout-template-picked', sync); window.removeEventListener('storage', sync) }
  }, [])
  return on
}

/** Compact's icon tips over `root` (the top bar). */
export function BarIconTips({ root }: { root: RefObject<HTMLElement | null> }) {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null)
  const timer = useRef(0)
  const hideTimer = useRef(0)
  const onTip = useRef(false)
  useEffect(() => {
    const el = root.current
    if (!el) return
    const target = (t: EventTarget | null) => (t as Element | null)?.closest?.<HTMLElement>('button[aria-label], [role="button"][aria-label], a[aria-label]') ?? null
    const show = (b: HTMLElement) => {
      window.clearTimeout(timer.current); window.clearTimeout(hideTimer.current)
      // An open menu covers the tip's spot; it names itself.
      if (b.getAttribute('aria-expanded') === 'true') { setTip(null); return }
      // Our tip replaces the browser's: no second, native one.
      if (b.title) { b.dataset.tipTitle = b.title; b.removeAttribute('title') }
      timer.current = window.setTimeout(() => {
        const r = b.getBoundingClientRect()
        if (r.width === 0) return
        setTip({ text: b.getAttribute('aria-label') ?? '', x: r.left + r.width / 2, y: r.bottom + 6 })
      }, 500)
    }
    const hide = () => { window.clearTimeout(timer.current); hideTimer.current = window.setTimeout(() => { if (!onTip.current) setTip(null) }, 150) }
    const over = (e: PointerEvent) => { const b = target(e.target); if (b) show(b) }
    const out = (e: PointerEvent) => { if (target(e.target) && !target(e.relatedTarget)) hide() }
    const focusIn = (e: FocusEvent) => { const b = target(e.target); if (b && b.matches(':focus-visible')) show(b) }
    // Escape hides it; so does pressing the control (Enter, Space, arrows).
    const esc = (e: KeyboardEvent) => { if (['Escape', 'Enter', ' ', 'ArrowDown'].includes(e.key)) { window.clearTimeout(timer.current); setTip(null) } }
    el.addEventListener('pointerover', over)
    el.addEventListener('pointerout', out)
    el.addEventListener('focusin', focusIn)
    el.addEventListener('focusout', hide)
    const down = () => { window.clearTimeout(timer.current); setTip(null) }
    el.addEventListener('pointerdown', down)
    window.addEventListener('keydown', esc, true)
    return () => {
      el.removeEventListener('pointerover', over); el.removeEventListener('pointerout', out)
      el.removeEventListener('focusin', focusIn); el.removeEventListener('focusout', hide); el.removeEventListener('pointerdown', down)
      window.removeEventListener('keydown', esc, true)
      window.clearTimeout(timer.current); window.clearTimeout(hideTimer.current)
    }
  }, [root])
  if (!tip) return null
  return (
    <OverlayPortal>
      <div
        role="tooltip"
        data-testid="bar-icon-tip"
        onPointerEnter={() => { onTip.current = true; window.clearTimeout(hideTimer.current) }}
        onPointerLeave={() => { onTip.current = false; setTip(null) }}
        className="fixed z-[9999] -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-card px-2.5 py-1 text-[13px] font-medium text-text shadow-lg"
        style={{ left: tip.x, top: tip.y }}
      >
        {tip.text}
      </div>
    </OverlayPortal>
  )
}
