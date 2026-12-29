import { useRef, useState, type ReactNode } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useNavigate } from 'react-router-dom'
import { ArrowLeftRight, Bug, ExternalLink, Lightbulb, LogOut, Settings2, Smartphone } from 'lucide-react'
import { DiscordIcon, GithubIcon } from '../../components/BrandIcon'

import { AccountAvatar } from '../../components/AccountAvatar'
import { accountIdentityName, type KiroAccountUsage } from '../../components/KiroAccountModal'
import Modal from '../../components/Modal'
import { Btn } from '../../components/ui'
import { Popover, PopoverAnchor, PopoverContent } from '../../components/ui/popover'
import { i18nT } from '../../i18n/t'
import { sendFeedback, useBarEdges, useFrameStyle, type WindowEdge } from '../../lib/shellLayout'
import { RailCommunityLinks } from './railChrome'
import { surfaceLabel } from '../../surfaces/registry'
import { uiLocation } from '../../uiLocations/uiLocation'
import { NAV_ITEMS } from './navItems'
import { RemoteCrewList } from '../layout/remoteCrews'
import type { AppShell } from '../appShell'
import { NavItem } from './navRow'

/** Window event that opens the rail customize modal from outside the rail groups. */
export const OPEN_RAIL_CUSTOMIZE_EVENT = 'mc:open-rail-customize'
export const openRailCustomize = () => window.dispatchEvent(new Event(OPEN_RAIL_CUSTOMIZE_EVENT))

interface FlyoutRoute { path: string; label: string; icon: ReactNode }

function FlyoutRow({ icon, label, onClick, active }: { icon: ReactNode; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm bg-transparent border-none cursor-pointer ${active ? 'bg-bg-hover text-text' : 'text-text hover:bg-bg-hover'}`}
    >
      <span className="w-4 h-4 flex items-center justify-center shrink-0 text-muted">{icon}</span>
      <span className="flex-1 min-w-0 truncate">{label}</span>
    </button>
  )
}

/** Checkpoint 64 (note 14): main's account mark (#39385), the signed-in
 *  account's initials in a circle, or an empty person circle with no reading.
 *  Wrapped to its own size, since AccountAvatar draws past a 20px slot. */
function ProfileAvatar({ size, usage }: { size: number; usage: KiroAccountUsage }) {
  return (
    <span className="flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <AccountAvatar usage={usage} size={size} />
    </span>
  )
}

/** A confirmation for a prototype-only action: it explains, then does nothing. */
function MockDialog({ open, title, body, confirm, onClose }: { open: boolean; title: string; body: string; confirm?: string; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth={420}
      footer={(
        <div className="flex w-full items-center justify-end gap-2">
          {confirm && <Btn onClick={onClose}>{i18nT('nav.profile_cancel')}</Btn>}
          <Btn primary onClick={onClose}>{confirm ?? i18nT('nav.profile_ok')}</Btn>
        </div>
      )}
    >
      <p className="m-0 text-sm text-text">{body}</p>
      <p className="mt-3 mb-0 rounded-md border border-dashed border-border px-3 py-2 text-[12px] text-muted">{i18nT('nav.profile_prototype_note')}</p>
    </Modal>
  )
}

/**
 * The rail's one permanent row (design exploration): the user's avatar,
 * opening a profile menu, the pattern Claude, Slack and Codex use. Who you are
 * comes first, then configuration (Settings, Customize, Edit layout), then
 * device and connection (phone, remote switching), then help and community
 * (Send feedback, Report issue, GitHub, Discord), then Sign out. The row shows
 * a chevron so it reads as opening a menu. Switch remote… opens the real
 * Crews list; Sign out is a prototype mock that explains and changes nothing. The flyout is a
 * Radix popover, portaled to the overlay root so the rail's `overflow-hidden`
 * cannot clip it.
 */
/** A menu row that opens an outside page in a new tab, marked with an arrow-out icon. */
function FlyoutLink({ icon, label, href, title }: { icon: ReactNode; label: string; href: string; title: string }) {
  return (
    <a
      role="menuitem"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
      aria-label={title}
      className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm text-text no-underline hover:bg-bg-hover"
    >
      <span className="w-4 h-4 flex items-center justify-center shrink-0 text-muted">{icon}</span>
      <span className="flex-1 min-w-0 truncate">{label}</span>
      <ExternalLink size={12} aria-hidden="true" className="text-muted shrink-0" />
    </a>
  )
}

/** Checkpoint 112: which way the account menu opens, toward the page from
 *  the edge its bar sits on (the sidebar, or the bar in `compact`), so it
 *  opens inside the window on every edge; Radix still flips it on collision. */
function useMenuSide(compact?: 'top' | 'bottom'): 'top' | 'bottom' | 'left' | 'right' {
  const edges = useBarEdges()
  const edge: WindowEdge = compact ? edges[compact] : edges.sidebar
  return edge === 'top' ? 'bottom' : edge === 'bottom' ? 'top' : edge === 'right' ? 'left' : 'right'
}

/** Up, Down, Home and End move between a menu's items (WAI-ARIA menu). */
function menuArrows(e: React.KeyboardEvent<HTMLDivElement>) {
  const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']
  if (!keys.includes(e.key)) return
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(x => !x.hasAttribute('disabled') && x.offsetParent !== null)
  if (!items.length) return
  e.preventDefault()
  const i = items.indexOf(document.activeElement as HTMLElement)
  const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
    : e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length
  items[to]?.focus()
}

export function RailSettingsFlyout({ settings, customize, collapsed, activePath, badge, phone, onNavigate, reportProblem, compact, usage = null }: {
  /** The account reading, for the initials (null: still reading). */
  usage?: KiroAccountUsage
  settings: FlyoutRoute
  customize: FlyoutRoute
  collapsed: boolean
  activePath: string
  badge?: ReactNode
  /** Present when phone connect can render. */
  phone?: { open: () => void }
  onNavigate?: () => void
  /** Opens the Report a problem flow (diagnostics, then a pre-filled issue). */
  reportProblem?: () => void
  /** Placed in a bar by Edit layout: an avatar button, with the menu opening
   *  below it (top bar) or above it (bottom bar) instead of to the side. */
  compact?: 'top' | 'bottom'
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [mock, setMock] = useState<'sign-out' | 'remote' | null>(null)
  const anchor = useRef<HTMLDivElement>(null)

  const isOn = (path: string) => activePath === path || activePath.startsWith(path + '/')
  const go = (path: string) => { setOpen(false); onNavigate?.(); navigate(path) }
  const narrow = useIsMobile()
  const side = useMenuSide(compact)
  const openMock = (which: 'sign-out' | 'remote') => { setOpen(false); setMock(which) }

  return (<>
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverAnchor asChild>
        {/* Note 96: the phone's Undo message sits above this row (undoSnackbar.tsx). */}
        <div ref={anchor} data-you-row="">
          {compact ? (
            <button
              type="button"
              onClick={() => setOpen(o => !o)}
              aria-label={i18nT('nav.profile_menu_label')}
              aria-haspopup="menu"
              aria-expanded={open}
              title={i18nT('nav.account_and_settings')}
              className="relative flex items-center justify-center w-7 h-7 rounded-full bg-transparent border-none cursor-pointer hover:bg-bg-hover"
            >
              <ProfileAvatar size={22} usage={usage} />
              {badge}
            </button>
          ) : (
          <NavItem
            path={settings.path}
            // Main's row (#39385): "Account & Settings" and the account's
            // initials, drawn past the row's 20px icon slot as main does. It
            // still opens the You menu.
            label={i18nT('nav.account_and_settings')}
            // Note 135: the initials badge matches the rows' icons above it.
            icon={<ProfileAvatar usage={usage} size={collapsed ? 24 : 22} />}
            active={open || isOn(settings.path) || isOn(customize.path)}
            collapsed={collapsed}
            // Clicking the avatar opens the menu.
            onClickOverride={() => setOpen(o => !o)}
            // Note 35: no › arrow, as in Crew today; only the update badge.
            badge={badge}
          />
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        side={side}
        align="end"
        sideOffset={10}
        collisionPadding={8}
        variant="list"
        className="w-64"
        role="menu"
        aria-label={i18nT('nav.profile_menu_label')}
        // A press on the avatar itself is its own toggle, not an outside click.
        onInteractOutside={e => { if (anchor.current?.contains(e.target as Node)) e.preventDefault() }}
        // Checkpoint 95: a WAI-ARIA menu moves with Up, Down, Home and End,
        // so Edit layout is reachable by keyboard (it only had Tab).
        onKeyDown={menuArrows}
      >
        {/* Who you are, before what you can do. */}
        <div className="flex items-center gap-2.5 px-2.5 py-2">
          <ProfileAvatar size={32} usage={usage} />
          <div className="min-w-0">
            {/* Note 34: the account's email, as Crew today shows it; the
                row's own name when no account is read. */}
            <div data-testid="profile-menu-identity" className="truncate text-sm font-medium text-text">{accountIdentityName(usage) || i18nT('nav.account_and_settings')}</div>
            <div className="truncate text-[12px] text-muted">{i18nT('nav.profile_menu_status')}</div>
          </div>
        </div>
        <div aria-hidden="true" className="my-1 h-px bg-border" />
        <FlyoutRow icon={settings.icon} label={settings.label} active={isOn(settings.path)} onClick={() => go(settings.path)} />
        <FlyoutRow icon={customize.icon} label={i18nT('nav.profile_customize_agents')} active={isOn(customize.path)} onClick={() => go(customize.path)} />
        {/* Note 71: Edit layout does nothing at phone width, so the phone's menu leaves it out. */}
        {!narrow && <FlyoutRow icon={<Settings2 size={16} />} label={i18nT('nav.rail_customize')} onClick={() => { setOpen(false); openRailCustomize() }} />}
        <div aria-hidden="true" className="my-1 h-px bg-border" />
        {/* The guide's target for phone pairing lives here since the drawer's row went (note 28). */}
        {phone && (
          <button
            type="button"
            role="menuitem"
            aria-label={i18nT('app.connect_your_phone')}
            onClick={() => { setOpen(false); phone.open() }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm bg-transparent border-none cursor-pointer text-text hover:bg-bg-hover"
            {...uiLocation('shell.connect-phone')}
          >
            <span className="w-4 h-4 flex items-center justify-center shrink-0 text-muted"><Smartphone size={16} /></span>
            <span className="flex-1 min-w-0 truncate">{i18nT('app.connect_your_phone')}</span>
          </button>
        )}
        <FlyoutRow icon={<ArrowLeftRight size={16} />} label={i18nT('nav.profile_switch_remote')} onClick={() => openMock('remote')} />
        <div aria-hidden="true" className="my-1 h-px bg-border" />
        {/* Help and community: feedback, problem reports and the project's
            public places, gathered from the top bar pill and the old sidebar
            footer links. */}
        <div className="px-2.5 pt-1 pb-0.5 text-[11px] font-medium uppercase tracking-wide text-muted">{i18nT('nav.profile_help_heading')}</div>
        <FlyoutRow icon={<Lightbulb size={16} />} label={i18nT('nav.send_feedback')} onClick={() => { setOpen(false); sendFeedback() }} />
        {reportProblem && <FlyoutRow icon={<Bug size={16} />} label={i18nT('app.report_issue')} onClick={() => { setOpen(false); reportProblem() }} />}
        <FlyoutLink icon={<GithubIcon size={15} />} label={i18nT('app.star_kirocrew_on_github')} href="https://github.com/kirodotdev/KiroCrew" title={i18nT('app.star_kirocrew_on_github')} />
        <FlyoutLink icon={<DiscordIcon size={15} />} label={i18nT('app.discord_community')} href="https://kiro.dev/discord/" title={i18nT('app.kiro_discord_community')} />
        <div aria-hidden="true" className="my-1 h-px bg-border" />
        <FlyoutRow icon={<LogOut size={16} />} label={i18nT('nav.profile_sign_out')} onClick={() => openMock('sign-out')} />
      </PopoverContent>
    </Popover>
    <MockDialog
      open={mock === 'sign-out'}
      title={i18nT('nav.profile_sign_out_title')}
      body={i18nT('nav.profile_sign_out_body')}
      confirm={i18nT('nav.profile_sign_out')}
      onClose={() => setMock(null)}
    />
    {/* "Switch remote…" is real: the same Crews list the switcher shows. */}
    <Modal
      open={mock === 'remote'}
      onClose={() => setMock(null)}
      title={i18nT('nav.profile_remote_title')}
      maxWidth={420}
    >
      <p className="m-0 mb-3 text-sm text-muted">{i18nT('nav.profile_remote_body')}</p>
      <RemoteCrewList onDone={() => setMock(null)} />
    </Modal>
  </>)
}

/**
 * The profile menu wherever Edit layout puts it: a row in the sidebar, or an
 * avatar button in the top or bottom bar. Reads its routes and actions from
 * the shell, so every placement opens the same menu.
 */
export function ShellProfileMenu({ shell, collapsed = false, compact }: {
  shell: Pick<AppShell, 'activePath' | 'updateAvailable' | 'hasRenderableMobileConnect' | 'setMobileConnectOpen' | 'closeMobileNav' | 'setReportProblemOpen'> & Partial<Pick<AppShell, 'kiroUsageState'>>
  collapsed?: boolean
  compact?: 'top' | 'bottom'
}) {
  const frame = useFrameStyle()
  const s = NAV_ITEMS.find(n => n.id === 'settings')!
  const cap = NAV_ITEMS.find(n => n.id === 'capabilities')!
  const dot = compact ? 'absolute top-0.5 right-0.5 w-2 h-2 bg-accent rounded-full' : collapsed ? 'absolute top-1 right-1 w-2 h-2 bg-accent rounded-full z-10' : 'absolute top-1/2 -translate-y-1/2 right-2 w-2 h-2 bg-accent rounded-full z-10'
  const badge = shell.updateAvailable
    ? <span title={i18nT('app.update_available')} role="status" aria-label={i18nT('app.update_available_2')} className={dot} />
    : undefined
  // Checkpoint 97: the Default layout draws production's own foot.
  if (frame === 'production') return <ProductionAccount shell={shell} collapsed={collapsed} compact={compact} badge={badge} />
  return (
    <RailSettingsFlyout
      settings={{ path: s.path, label: surfaceLabel(s), icon: s.icon }}
      customize={{ path: cap.path, label: surfaceLabel(cap), icon: cap.icon }}
      collapsed={collapsed}
      activePath={shell.activePath}
      badge={badge}
      phone={shell.hasRenderableMobileConnect ? { open: () => shell.setMobileConnectOpen(true) } : undefined}
      onNavigate={shell.closeMobileNav}
      reportProblem={() => shell.setReportProblemOpen(true)}
      compact={compact}
      usage={shell.kiroUsageState ?? null}
    />
  )
}

/**
 * Checkpoint 97: production Crew's foot, for the Default layout
 * (upstream navRail.tsx 396-455), in production's order: Connect your phone
 * (when it can pair), Customize, Account & Settings (opens Settings, no
 * menu), then the Star us, Report issue and Discord row. Drawn at the rail's
 * bottom, like production. `withAccount` false: the account row is drawn in
 * the sidebar column instead (edit mode, where it is a movable item) or in a
 * bar, so only the fixed parts are here.
 */
export function ProductionFoot({ shell, collapsed, withAccount }: {
  shell: Pick<AppShell, 'activePath' | 'hasRenderableMobileConnect' | 'setMobileConnectOpen' | 'closeMobileNav' | 'setReportProblemOpen' | 'updateAvailable'> & Partial<Pick<AppShell, 'kiroUsageState'>>
  collapsed: boolean
  withAccount: boolean
}) {
  const cap = NAV_ITEMS.find(n => n.id === 'capabilities')!
  const isOn = (path: string) => shell.activePath === path || shell.activePath.startsWith(path + '/')
  return (
    // Checkpoint 112 (cp110/cp111 test N1): min-w-0 keeps the foot inside the
    // icon strip. The hidden community row (max-h-0, whitespace-nowrap) still
    // gave the grid track its 136 px min-content width, so Customize and
    // Account and settings drew wider than the 58 px strip. Collapsed, they are
    // icon-only NavItems, as production's rail foot is (upstream
    // website/src/shell/nav/navRail.tsx, the capabilities row and the
    // Account and settings NavItem with collapsed={effectiveCollapsed}).
    <div className="flex w-full min-w-0 flex-col gap-0.5" data-production-foot="">
      {shell.hasRenderableMobileConnect && (
        <NavItem
          path="#"
          label={i18nT('app.connect_your_phone')}
          icon={<Smartphone size={20} />}
          active={false}
          collapsed={collapsed}
          onClick={shell.closeMobileNav}
          onClickOverride={() => shell.setMobileConnectOpen(true)}
          {...uiLocation('shell.connect-phone')}
        />
      )}
      <NavItem path={cap.path} label={surfaceLabel(cap)} icon={cap.icon} active={isOn(cap.path)} collapsed={collapsed} onClick={shell.closeMobileNav} />
      {withAccount && <ShellProfileMenu shell={shell} collapsed={collapsed} />}
      <RailCommunityLinks effectiveCollapsed={collapsed} setReportProblemOpen={shell.setReportProblemOpen} />
    </div>
  )
}

/** Production's Account & Settings: a row (or, in a bar, the avatar).
 *  Checkpoint 112 (Muna): in Default it opens a small menu, Edit layout and
 *  Settings (the page it opened before), in the You menu's style, placement
 *  and keys; everything else stays production. */
function ProductionAccount({ shell, collapsed, compact, badge }: {
  shell: Pick<AppShell, 'activePath' | 'closeMobileNav'> & Partial<Pick<AppShell, 'kiroUsageState'>>
  collapsed: boolean
  compact?: 'top' | 'bottom'
  badge?: ReactNode
}) {
  const navigate = useNavigate()
  const s = NAV_ITEMS.find(n => n.id === 'settings')!
  const isOn = (path: string) => shell.activePath === path || shell.activePath.startsWith(path + '/')
  const usage = shell.kiroUsageState ?? null
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const narrow = useIsMobile()
  const side = useMenuSide(compact)
  const label = i18nT('nav.account_and_settings')
  const toggle = () => setOpen(o => !o)
  // Escape closes the menu and puts focus back on the account button.
  const back = () => anchor.current?.querySelector<HTMLElement>('button, [role="button"], a, [tabindex="0"]')?.focus()
  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <PopoverAnchor asChild>
        <div ref={anchor} data-you-row="" className={compact ? '' : 'w-full'}>
          {compact ? (
            <button
              type="button"
              onClick={toggle}
              aria-label={label}
              aria-haspopup="menu"
              aria-expanded={open}
              title={label}
              className="relative flex items-center justify-center w-7 h-7 rounded-full bg-transparent border-none cursor-pointer hover:bg-bg-hover"
            >
              <ProfileAvatar size={22} usage={usage} />
              {badge}
            </button>
          ) : (
            <NavItem
              path={s.path}
              label={label}
              icon={<ProfileAvatar usage={usage} size={collapsed ? 24 : 22} />}
              active={open || isOn(s.path)}
              collapsed={collapsed}
              onClickOverride={toggle}
              badge={badge}
            />
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        side={side}
        align="end"
        sideOffset={10}
        collisionPadding={8}
        variant="list"
        className="w-56"
        role="menu"
        aria-label={i18nT('nav.profile_menu_label')}
        onInteractOutside={e => { if (anchor.current?.contains(e.target as Node)) e.preventDefault() }}
        onEscapeKeyDown={() => requestAnimationFrame(back)}
        ref={menu}
        onOpenAutoFocus={e => { e.preventDefault(); requestAnimationFrame(() => menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()) }}
        onKeyDown={menuArrows}
      >
        {/* Edit layout does nothing at phone width (note 71), so the phone leaves it out. */}
        {!narrow && <FlyoutRow icon={<Settings2 size={16} />} label={i18nT('nav.rail_customize')} onClick={() => { setOpen(false); openRailCustomize() }} />}
        <FlyoutRow icon={s.icon} label={surfaceLabel(s)} active={isOn(s.path)} onClick={() => { setOpen(false); shell.closeMobileNav?.(); navigate(s.path) }} />
      </PopoverContent>
    </Popover>
  )
}
