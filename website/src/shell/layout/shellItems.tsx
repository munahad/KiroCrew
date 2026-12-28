/**
 * Label, icon and destination for an item placed in the top bar or the bottom
 * bar (design exploration). Built-in pages resolve through the surface
 * registry; Discover and Library are the rail's own App Store rows; the window
 * toggles act instead of navigating. `useBarItemMeta` adds the items that need
 * live data: installed apps, single mates and pinned sessions.
 */
import { crewDisplayName } from '../../components/AgentSelector'
import { useCallback, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Blocks, Boxes, CalendarCheck, ClipboardCheck, Compass, Fullscreen, LayoutGrid, LayoutList, Lightbulb, Megaphone, MessageSquare, Palette, Smartphone, Square, SquarePen, SquareTerminal, UserPlus, Workflow, Wrench } from 'lucide-react'

import CrewAvatar from '../../components/CrewAvatar'
import { membersRosterQuery } from '../../api/membersQuery'
import { i18nT } from '../../i18n/t'
import { getBuiltinSurface, surfaceLabel } from '../../surfaces/registry'
import { useAppSelector } from '../../store'
import { CREW_BOARD_ITEM, NEW_BOT_ITEM, MENU_APPS, MENU_AUTOMATIONS, MENU_TOOLS, FEATURE2_ITEM, FEEDBACK_ITEM, FOCUS_ITEM, NEW_SESSION_ITEM, PHONE_ITEM, TERMINAL_ITEM, placesOf, type ShellZone } from '../../lib/shellLayout'
import { MATE_PIN_PREFIX, SESSION_PIN_PREFIX } from '../../lib/railLayout'
import { sessionDisplayTitle } from '../../utils/sessionDisplayTitle'
import { NavItem } from '../nav/navRow'

export interface ShellItemMeta {
  label: string
  icon: ReactNode
  path?: string
  /** A pinned session: opening it switches the chat to that session. */
  sessionKey?: string
}

/** Query parameter the Mates page opens a mate by (see railPins.tsx). */
const MEMBER_PARAM = 'member'

export function shellItemMeta(id: string, size = 16): ShellItemMeta | null {
  // Checkpoint 100 (Compact): the group menus.
  if (id === MENU_AUTOMATIONS) return { label: i18nT('nav.layout_menu_automations'), icon: <Workflow size={size} /> }
  if (id === MENU_APPS) return { label: i18nT('nav.layout_menu_apps'), icon: <Blocks size={size} /> }
  if (id === MENU_TOOLS) return { label: i18nT('nav.layout_menu_tools'), icon: <Wrench size={size} /> }
  if (id === TERMINAL_ITEM) return { label: i18nT('app.terminal'), icon: <SquareTerminal size={size} /> }
  if (id === PHONE_ITEM) return { label: i18nT('app.connect_your_phone'), icon: <Smartphone size={size} /> }
  if (id === FEEDBACK_ITEM) return { label: i18nT('nav.send_feedback'), icon: <Lightbulb size={size} /> }
  if (id === FOCUS_ITEM) return { label: i18nT('app.focus_mode'), icon: <Fullscreen size={size} /> }
  // Checkpoint 66 (note 39): two shortcuts. New session acts; Crew Board is a page.
  if (id === NEW_SESSION_ITEM) return { label: i18nT('nav.layout_new_session'), icon: <SquarePen size={size} /> }
  if (id === NEW_BOT_ITEM) return { label: i18nT('nav.layout_new_bot'), icon: <UserPlus size={size} />, path: '/members?create=1' }
  if (id === CREW_BOARD_ITEM) return { label: i18nT('nav.layout_crew_board'), icon: <LayoutList size={size} />, path: '/crew-board' }
  if (id === 'apps') return { label: i18nT('nav.discover'), icon: <Compass size={size} />, path: '/apps' }
  if (id === 'apps-library') return { label: i18nT('nav.library'), icon: <LayoutGrid size={size} />, path: '/apps/library' }
  // Made-up items (prototype only): the sample apps open Discover; Feature 2 opens nothing.
  if (id === 'demo-app:release-notes') return { label: i18nT('nav.demo_app_release_notes'), icon: <Megaphone size={size} />, path: '/apps' }
  if (id === 'demo-app:standup-bot') return { label: i18nT('nav.demo_app_standup_bot'), icon: <CalendarCheck size={size} />, path: '/apps' }
  if (id === 'demo-app:design-critique') return { label: i18nT('nav.demo_app_design_critique'), icon: <Palette size={size} />, path: '/apps' }
  if (id === 'demo-app:dev-fleet') return { label: i18nT('nav.demo_app_dev_fleet'), icon: <Boxes size={size} />, path: '/apps' }
  if (id === FEATURE2_ITEM) return { label: i18nT('nav.demo_tool_feature_2'), icon: <Square size={size} /> }
  // Note 101: Task Runner draws the clipboard glyph everywhere (the option 3
  // palette and the phone drawer read this), not the App Store rocket SVG.
  if (id === 'projects') { const s = getBuiltinSurface(id); return s ? { label: surfaceLabel(s), icon: <ClipboardCheck size={size} />, path: s.route } : null }
  const s = getBuiltinSurface(id)
  return s ? { label: surfaceLabel(s), icon: s.icon, path: s.route } : null
}

/** Meta for every item a bar can hold, including apps, mates and sessions. */
export function useBarItemMeta(apps: readonly { id: string; label: string; icon: ReactNode; path: string }[]) {
  const roster = useQuery({ ...membersRosterQuery }).data
  const slots = useAppSelector(s => s.dashboard.slots)
  return useCallback((id: string, size = 16): ShellItemMeta | null => {
    const base = shellItemMeta(id, size)
    if (base) return base
    if (id.startsWith(MATE_PIN_PREFIX)) {
      const m = roster?.find(x => x.slug === id.slice(MATE_PIN_PREFIX.length))
      return m ? { label: crewDisplayName(m as never), icon: <CrewAvatar seed={m.name} avatar={m.avatar} size={size} />, path: `/members?${MEMBER_PARAM}=${encodeURIComponent(m.name)}` } : null
    }
    if (id.startsWith(SESSION_PIN_PREFIX)) {
      const s = slots.find(x => x.key === id.slice(SESSION_PIN_PREFIX.length))
      // Note 103: the name the row shows ("Untitled session"), never a placeholder title.
      return s ? { label: sessionDisplayTitle(s), icon: <MessageSquare size={size} />, path: '/chat', sessionKey: s.key } : null
    }
    const a = apps.find(x => x.id === id)
    return a ? { label: a.label, icon: a.icon, path: a.path } : null
  }, [roster, slots, apps])
}

/** Whether an item may sit in a bar. Every item can now; kept for call sites. */
export function canSitInBar(_id: string): boolean {
  return true
}

/** Every area an item may go to (lib/shellLayout.ts placesOf): all three for
 *  every item except where placesOf says otherwise. */
export function zonesFor(id: string): ShellZone[] {
  return placesOf(id).filter((z): z is ShellZone => z !== 'none')
}

/** Checkpoint 66 (note 39): the Crew Board shortcut opens the board of the
 *  session on screen (the board is keyed on a conductor session). With no
 *  session open yet it opens the page, which says to pick one.
 *  shortcut: one conductor at a time; a list of every board would need a
 *  gateway endpoint that lists ledgers. */
export const crewBoardPath = (slotKey: string | null | undefined) =>
  slotKey ? `/crew-board?conductor=${encodeURIComponent(slotKey)}` : '/crew-board'

/** The Crew Board shortcut as a sidebar row. */
export function CrewBoardNavRow({ label, collapsed, active, onNavigate }: { label: string; collapsed: boolean; active: boolean; onNavigate?: () => void }) {
  const slotKey = useAppSelector(s => s.chat.activeSlot)
  const m = shellItemMeta(CREW_BOARD_ITEM)!
  return <NavItem navId={CREW_BOARD_ITEM} path={crewBoardPath(slotKey)} label={label} icon={m.icon} active={active} collapsed={collapsed} onClick={onNavigate} />
}
