/**
 * The Chat focused template (design exploration, checkpoint 94).
 *
 * Only the chat shows: no top bar, no bottom bar, no sidebar column. The
 * Crew logo stays at the top left as the one way in. It opens the sidebar
 * with every item in it (the template puts them all there) as an overlay
 * over the page, so the chat does not move. The logo again, Escape, a
 * press outside, or picking an item closes it.
 *
 * The page keeps a 56px gutter on its left for the logo, so the logo never
 * covers the page's own controls. No rail is drawn in it.
 *
 * Accessibility: the logo is a button named "Sidebar" with aria-expanded and
 * aria-controls. Opening moves focus into the sidebar; closing gives it back
 * to the logo. The sidebar slides in over 180ms, or appears at once with
 * Reduce motion on.
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

import { i18nT } from '../../i18n/t'
import { railWidthFor } from '../../hooks/useRailWidth'
import type { AppShell } from '../appShell'
import { RailHeaderGlyph } from '../nav/railChrome'
import { ShellNavRail } from '../nav/navRail'
import { readHeldItem } from './keyboardMove'

const PANEL_ID = 'chat-focused-sidebar'

/** Marked on <html> while the sidebar is open, so edit mode's own Escape
 *  (Cancel) leaves it to this one (toolbarEdit.tsx, dragOnlyEdit.tsx). */
export const CHAT_FOCUSED_OPEN_ATTR = 'data-chat-focused-open'

export function ChatFocusedLauncher({ shell, editing = false }: { shell: AppShell; editing?: boolean }) {
  const [open, setOpen] = useState(false)
  const [shown, setShown] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) btn.current?.focus()
  }

  // Picking a page closes it.
  const path = location.pathname + location.search
  const firstPath = useRef(path)
  useEffect(() => {
    if (path !== firstPath.current) { firstPath.current = path; setOpen(false) }
  }, [path])

  // Slide in after mount, so the move runs; focus the first control.
  useEffect(() => {
    if (!open) { setShown(false); return }
    const raf = requestAnimationFrame(() => {
      setShown(true)
      panel.current?.querySelector<HTMLElement>('a[href], button:not([disabled]), [tabindex="0"]')?.focus()
    })
    return () => cancelAnimationFrame(raf)
  }, [open])

  useEffect(() => {
    if (!open) return
    document.documentElement.setAttribute(CHAT_FOCUSED_OPEN_ATTR, '')
    return () => document.documentElement.removeAttribute(CHAT_FOCUSED_OPEN_ATTR)
  }, [open])
  // Edit mode opens and closes it fresh; nothing carries over.
  useEffect(() => { setOpen(false) }, [editing])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      // A held item's Escape puts the item back; the sidebar stays.
      if (e.key !== 'Escape' || e.defaultPrevented || readHeldItem()) return
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    const away = (e: PointerEvent) => {
      // Checkpoint 96: in edit mode it stays open until the logo or Escape,
      // so items can be moved and the toolbar used beside it.
      if (editing) return
      const t = e.target as Node
      if (panel.current?.contains(t) || btn.current?.contains(t)) return
      // A menu or dialog the sidebar opened (the You menu) is not "outside".
      if (t instanceof Element && t.closest('[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper]')) return
      close(false)
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', away, true)
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', away, true) }
  })

  // Picking an item that is an action (New session, Terminal) closes it too.
  const onPanelClick = (e: React.MouseEvent) => {
    // In edit mode a click on an item selects it; the sidebar stays open.
    if (editing) return
    const t = e.target as Element
    // Checkpoint 95: Account and settings opens its own menu; the sidebar stays
    // open under it (picking Edit layout or a page from that menu closes it).
    if (t.closest('[data-you-row]')) return
    if (t.closest('a[href], [data-rail-item], [data-nav-id]')) window.setTimeout(() => setOpen(false), 0)
  }

  const width = railWidthFor({ isMobile: false, collapsed: false })
  const name = i18nT('nav.layout_chat_focused_logo')
  return (
    <>
      <button
        ref={btn}
        type="button"
        aria-label={name}
        title={name}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        onClick={() => (open ? close() : setOpen(true))}
        data-testid="chat-focused-logo"
        className="group fixed left-3 top-3 z-[95] flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-bg-elevated shadow-md hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        style={{ top: 'calc(var(--edit-band-h, 36px) + 8px)' }}
      >
        <RailHeaderGlyph avatar={shell.avatar} boxClass="w-6 h-6" iconSize={18} />
      </button>
      {open && (
        <>
          <div aria-hidden="true" className={`fixed inset-0 z-[93] bg-black/30 transition-opacity duration-150 motion-reduce:transition-none ${shown ? 'opacity-100' : 'opacity-0'}`} />
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the items inside are the controls; this only notices a pick */}
          <div
            ref={panel}
            id={PANEL_ID}
            data-testid="chat-focused-sidebar"
            onClick={onPanelClick}
            className={`fixed bottom-0 left-0 z-[94] flex flex-col pb-2 ${editing ? 'pt-12' : 'pt-2'} transition-transform [&>nav]:flex-1 [&>nav]:min-h-0 duration-[180ms] ease-out motion-reduce:transition-none ${shown ? 'translate-x-0' : '-translate-x-full'}`}
            style={{ width, top: 'var(--edit-band-h, 36px)' }}
          >
            {/* Always drawn expanded: it opens to show every item by name. */}
            <ShellNavRail shell={{ ...shell, effectiveCollapsed: false }} />
          </div>
        </>
      )}
    </>
  )
}
