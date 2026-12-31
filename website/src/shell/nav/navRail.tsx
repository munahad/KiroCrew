import { surfaceLabel } from '../../surfaces/registry'
import { ProductionFoot, ShellProfileMenu } from './railSettingsFlyout'
import { railWidthFor } from '../../hooks/useRailWidth'
import { FOCUS_INSET } from '../../hooks/useFocusMode'
import { AlertTriangle, ArrowUp, Compass, KeyRound, LayoutGrid, SquareTerminal, Search as SearchIcon } from 'lucide-react'
import { motion } from 'framer-motion'
import { toggleBottomTerminal } from '../../hooks/useBottomTerminal'
import { focusPopout as focusTerminalPopout } from '../../utils/terminalPopout'
import { preloadTerminalOnIntent } from '../../components/terminalSessions'
import { i18nT } from '../../i18n/t'
import { uiLocation } from '../../uiLocations/uiLocation'
import { isAppNavId } from '../../appNotificationBadges'
import { isChatRoute } from './routeActive'
import { RailBrandToggle, RailHeader } from './railChrome'
import { isFirstStart, useBareAreas } from '../layout/pickedTemplate'
import { BarMoveGrip } from '../layout/barMove'
import { PinnedRailGroups } from './railPins'
import { forwardRailContextMenu, pinAtPoint } from './railPinDrop'
import { RAIL_PIN_MIME } from '../../lib/railLayout'
import {
  CREW_BOARD_ITEM, NEW_BOT_ITEM, FEATURE2_ITEM, SAMPLE_EXTRA_IDS, isSampleExtra, isWidgetItem, isWindowToggle, moveItem, removeFromBars, setSidebarMembership, useBarEdges, useLayoutEditing, useLogoShown, useWidgetsIn,
  SAMPLE_BADGES, useFrameStyle, useProfilePlace,
} from '../../lib/shellLayout'
import { ShellWidget } from '../layout/shellWidgets'
import { DragOwnedByParent } from '../layout/dragOwner'
import { SidebarTools } from '../layout/sidebarTools'
import { CrewBoardNavRow, shellItemMeta } from '../layout/shellItems'

/** Sidebar-wide drop while editing: the groups' own drop host handles drops over
 *  them (and marks the event handled); this catches the rest of the sidebar. */
const railWideDropProps = {
  onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(RAIL_PIN_MIME)) e.preventDefault() },
  onDrop: (e: React.DragEvent) => {
    if (e.defaultPrevented || !e.dataTransfer.types.includes(RAIL_PIN_MIME)) return
    e.preventDefault()
    const id = e.dataTransfer.getData(RAIL_PIN_MIME)
    if (isWindowToggle(id)) { moveItem(id, 'sidebar'); return }
    // Widgets are ordinary rows now: they land where they are dropped.
    if (isWidgetItem(id)) { if (pinAtPoint(id, e.clientY)) moveItem(id, 'sidebar'); return }
    if (id && pinAtPoint(id, e.clientY)) { removeFromBars(id); setSidebarMembership(id, true) }
  },
}
import { DEMO_APP_IDS, defaultGroupOf, isDemoApp, useRailLayout } from '../../lib/railLayout'
import { lastPageRow, useSidebarRows } from '../../lib/sidebarGrid'
import { readAppNavHidden, toggleAppNavHidden } from '../../lib/appNavHidden'
import { appPathname } from '../../lib/basePath'
import { MOBILE_NAV_WIDTH, type AppShell } from '../appShell'
import { NavItem, NavBadge, NavRowLayoutKey } from './navRow'
import { AppRowPopoutAction } from './appRowPopoutAction'
import { DockMatesSection, useDockMates, useDockMatesSectionOpen } from './matesDock'
import { hiddenChromeProps } from '../focus/focusChrome'
import { coversPaneProps } from '../../hooks/paneVisibility'
import { useScrollEdgesY } from '../../hooks/useScrollEdges'
import { DRAWER_MORE_BELOW_MASK } from './adaptiveMobileRail'

/** Built-ins keep their shipped group; anything else (an installed app) joins Apps. */
// The Crew Board shortcut (checkpoint 66) joins the pages, not Apps.
const STATIC_RAIL_IDS = new Set(['chat', 'members', 'schedule', 'artifacts', 'apps', 'apps-library', 'shortcut:crew-board'])
const railDefaultIsStatic = (id: string) => STATIC_RAIL_IDS.has(id) || id.startsWith('capabilities-')
/** The two made-up pinned apps' names and icons (prototype only). */
/** A made-up item's label and icon (prototype only; shellItems.tsx). */
const demoAppMeta = (id: string) => shellItemMeta(id)!
const railDefaultGroup = (id: string) => (railDefaultIsStatic(id) ? defaultGroupOf(id) : 'apps')

/**
 * The main navigation: the desktop rail, and the phone nav drawer with its scrim,
 * which share one body. Mostly markup: apart from the docked mates and the app
 * list's scroll-edge cue, every value it reads comes from {@link useAppShell}.
 */
/** Checkpoint 97: production's app row marks (#31959): an update waiting
 *  (accent circle with ↑) and needs attention (⚠). Prototype sample data,
 *  like SAMPLE_BADGES: Release Notes has an update, Standup Bot a warning.
 *  Same look and names as production's AppStatusMarks (navRow.tsx). */
function SampleAppMarks({ id, collapsed }: { id: string; collapsed: boolean }) {
  if (!SAMPLE_BADGES) return null
  if (id === 'demo-app:release-notes') {
    const label = i18nT('app.app_rail_update_available', { version: '1.4.0' })
    return (
      <span role="status" aria-label={label} title={label} data-testid="app-rail-update-mark"
        className={`${collapsed ? 'absolute top-0.5 left-0 z-10 w-[11px] h-[11px]' : 'shrink-0 w-[14px] h-[14px]'} rounded-full bg-accent text-accent-fg flex items-center justify-center`}>
        <ArrowUp size={collapsed ? 8 : 10} strokeWidth={3} aria-hidden />
      </span>
    )
  }
  if (id === 'demo-app:standup-bot') {
    const label = i18nT('app.app_rail_backend_failing')
    return (
      <span role="status" aria-label={label} title={label} data-testid="app-rail-attention-mark"
        className={`${collapsed ? 'absolute bottom-0.5 left-0 z-10' : 'shrink-0'} flex items-center text-warn`}>
        <AlertTriangle size={collapsed ? 10 : 12} strokeWidth={2.5} aria-hidden />
      </span>
    )
  }
  return null
}

export function ShellNavRail({ shell }: { shell: AppShell }) {
  const {
    terminalEnabled, terminalPoppedOut, bottomTerminalOpen, getActiveSlotProject, navigate, branding, botName, avatar,
    isMobile, focusActive, focusChromeInert, railPeek, railPeekSurface, mobileNavMounted, mobileNavOpen, mobileNavX, mobileNavPanelRef,
    mobileNavScrimRef, mobileNavScrim, closeMobileNavDrawer, advertisedNavItems, sortedAppGroup, allAppGroup,
    appBadges, discoverBadges, railAppBadges, railAppRunStates,
    commandPalette, kiroSignInPrompt, openKiroSignIn, discoverInRail,
    toggleNav, effectiveCollapsed, closeMobileNav, activePath, libraryNavActive,
    discoverNavActive, isChat, navRowActive,
  } = shell
  // Note 55 (checkpoint 68): main's starred Bots show under the Bots row. A
  // docked Bot's row is the lit one while its chat is open, so the Bots page
  // row is not lit too (as main does).
  const { openIsDocked } = useDockMates()
  const [matesSectionOpen, toggleMatesSection] = useDockMatesSectionOpen()
  const openMateLit = openIsDocked && (effectiveCollapsed || matesSectionOpen)
  // Design exploration: the widgets placed in the sidebar, drawn as rows.
  const sidebarWidgets: string[] = useWidgetsIn('sidebar')
  const layoutEditing = useLayoutEditing()
  const frame = useFrameStyle()
  // Checkpoint 97: production draws the starred Bots section after the last
  // page row (Artifacts); Muna's frame keeps it under the Bots row (note 55).
  const railLayout = useRailLayout()
  // Checkpoint 123 (cp122 test): the last built-in page row as drawn, not
  // always Artifacts, so a page moved below Artifacts never draws under the
  // starred Bots heading (it looked like part of Bots).
  useSidebarRows()
  const lastPage = lastPageRow(railLayout)
  const botsHostId = frame === 'production' && lastPage ? lastPage : 'members'
  const profilePlace = useProfilePlace()
  const logoShown = useLogoShown()
  const barEdges = useBarEdges()
  // Checkpoint 107: lying on the top or bottom edge, the sidebar's rows are
  // icons (a tool window bar's look, JetBrains), named on hover.
  const lyingRail = !isMobile && (barEdges.sidebar === 'top' || barEdges.sidebar === 'bottom')
  const railNarrow = effectiveCollapsed || lyingRail
  // Checkpoint 118: the collapsed strip on a side edge opens on any empty click (normal view only).
  const stripOpens = !isMobile && effectiveCollapsed && !lyingRail && !layoutEditing && !focusActive
  // Checkpoint 98 (Muna): All in top bar's sidebar, brought back by an item,
  // holds only its items (pickedTemplate.ts).
  const bare = useBareAreas().sidebar && !isMobile
  const [attachDrawerScroller, drawerEdges, , attachDrawerContent] = useScrollEdgesY<HTMLDivElement>()

  // Render one standard nav row (used by the top-fixed mains, the Apps list,
  // and the bottom-fixed section). Active-state, mobile close, chat pin
  // toggle, and badge wiring are identical across sections.
  // `surfaceLabel` resolves `labelKey` against the active language at render
  // time; a surface with no key (app-contributed) falls back to its literal.

  const renderNavRow = (
    n: { path: string; id: string; label: string; labelKey?: string; icon: React.ReactNode; appName?: string },
    /** The user's rail-only name for this row, when set. */
    label?: string,
    /** A pin inside this row's section is the selected row (see railPins). */
    covered = false,
    /** The More panel: drawn with its label even when the sidebar is collapsed. */
    expanded = false,
  ) => (
    <NavItem
      navId={n.id}
      path={n.path}
      label={label ?? surfaceLabel(n)}
      icon={n.icon}
      active={!covered && navRowActive(n.path) && !(n.id === 'members' && openMateLit)}
      collapsed={railNarrow && !expanded}
      onClick={closeMobileNav}
      // The chat row, while chat is the page on screen, toggles the sessions
      // sidebar instead of navigating. Whether chat is STILL where the app is
      // going is read from the address bar at click time, not from the rendered
      // route: react-router wraps every location update in startTransition, so
      // after a click on another row history has already moved while this rail
      // keeps rendering chat until that render commits -- hundreds of ms on a
      // loaded machine. A click on the chat row inside that window means "come
      // back", and reading the rendered route there turned it into a pin toggle
      // that navigated nowhere. `appPathname()` strips the build's base so the
      // test matches the router's own base-less pathname. No leave ask on that
      // path: the page on screen is the one being returned to, and it was asked
      // when it was left.
      onClickOverride={isChat && (activePath === n.path || activePath.startsWith(n.path + '/'))
        ? () => {
          if (isChatRoute(appPathname())) window.dispatchEvent(new Event('toggle-pin-chat-sidebar'))
          else navigate(n.path)
        }
        : undefined}
      badge={<NavBadge navId={n.id} collapsed={railNarrow} appBadges={isAppNavId(n.id) ? railAppBadges : appBadges} runState={n.appName ? railAppRunStates[n.appName] : undefined} />}
    />
  )

  // An Apps-group row with its pop-out action beside it. The action is a
  // sibling of the row, never a child (the row is itself a `role="button"`),
  // and the row's trailing padding widens so its chord and badges sit clear of
  // the action. Expanded desktop rail only: the collapsed rail's icon rows and
  // the phone drawer carry no pop-out entry point. The DragOverlay ghost uses
  // `renderNavRow` directly, so the floating copy carries no action either.
  // Note 221: `expanded` is the More panel, which names every row even when
  // the sidebar is collapsed (Task Runner showed as a bare icon there).
  const renderAppRow = (n: Parameters<typeof renderNavRow>[0], expanded = false) => (
    (!railNarrow || expanded) && !isMobile ? (
      <div className="relative group/approw [&>.nav-item]:pr-9">
        {renderNavRow(n, undefined, false, expanded)}
        <AppRowPopoutAction route={n.path} label={surfaceLabel(n)} active={navRowActive(n.path)} />
      </div>
    ) : renderNavRow(n)
  )

  const rowLayoutKey = `${effectiveCollapsed}|${discoverInRail}|${advertisedNavItems.map(n => n.id).join(',')}|${sortedAppGroup.map(n => n.id).join(',')}`

  return (
    <NavRowLayoutKey.Provider value={rowLayoutKey}>
      {/* Mobile backdrop — opacity is animated by animateDrawer in lockstep
          with the panel (compositor), so there is no framer fade here; it
          mounts at 0 and the slide carries it. Mounted for the whole phase so
          the slide-out fade is not cut short.
          aria-hidden: the scrim is decorative — its click-to-dismiss is a
          pointer convenience, and keyboard users dismiss via Escape (handled
          where the drawer state lives). A focusable full-screen scrim would
          add a giant tab stop over the whole page, which is why this is NOT
          the Clickable component. */}
      {isMobile && mobileNavMounted && (
        <motion.div
          ref={mobileNavScrimRef}
          data-testid="nav-backdrop"
          aria-hidden="true"
          style={{ opacity: mobileNavScrim }}
          className="fixed inset-0 z-[46] bg-black/50 backdrop-blur-xs"
          onClick={closeMobileNavDrawer}
        />
      )}

      {/* Nav */}
      {/* Desktop rail and mobile drawer share one body but get DIFFERENT
          wrappers, and only the mobile drawer sits inside AnimatePresence.
          An exit animation on the desktop rail is actively wrong: when the
          viewport crosses the mobile threshold, the shell grid drops its
          `nav` area in the same render — AnimatePresence would keep the
          exiting rail mounted with its frozen `gridArea: 'nav'` style, and
          CSS auto-places that orphaned item into an implicit row BELOW the
          content (the rail visibly jumped under the chat input before
          sliding away). The desktop rail therefore unmounts instantly at
          the threshold; only the fixed-position drawer animates in/out. */}
      {(() => {
        const navBody = (<>
        {/* Top-fixed: the menu row. The sidebar toggle lives HERE, not in the topbar. */}
        <div className="sidebar-top shrink-0 flex flex-col gap-0.5 px-2 pt-2">
          {/* Desktop: the brand + expand toggle moved to the top bar
              (topbar/topBarRailToggle.tsx). The phone drawer keeps its header. */}
          {isMobile ? (
            <RailBrandToggle effectiveCollapsed={effectiveCollapsed} toggleNav={toggleNav} avatar={avatar} branding={branding} botName={botName} />
          ) : (
            /* Design exploration: the brand, the collapse toggle and Back/Forward
               head the sidebar (as in Claude, Codex and Slack) instead of the
               top bar. Expanded they share one row; collapsed, the logo is the
               expand control and the arrows stack under it. */
            <>
              {/* Checkpoint 99 (1c): the bar's move grip, at its start. */}
              <BarMoveGrip bar="sidebar" />
              {/* Round 1: the logo is optional, and the collapse button is its
                  own control, so a collapsed sidebar can always be expanded. */}
              {/* Checkpoint 98: a bare sidebar keeps only a logo brought back
                  into it, and no collapse button. */}
              {!(bare && !logoShown) && <RailHeader effectiveCollapsed={railNarrow} toggleNav={toggleNav} avatar={avatar} branding={branding} botName={botName} showLogo={logoShown} noCollapse={bare} lying={lyingRail} />}
              {/* Checkpoint 97: production's hairline under the expanded header (upstream navRail.tsx:197). */}
              {frame === 'production' && logoShown && !railNarrow && <div aria-hidden="true" className="h-px bg-border shrink-0 mb-[7px]" />}
            </>
          )}
          {/* Hairline under the expanded header (collapsed rail has none —
              the big logo alone separates well). */}
          {isMobile && !effectiveCollapsed && <div aria-hidden="true" className="h-px bg-border shrink-0 mb-[7px]" />}
        </div>

        {/* Rail groups: scroll in their OWN frame when the layout is long —
            the top (menu row) and bottom sections stay pinned.
            Collapsed hover labels are portaled to the body-level overlay root (see NavItem /
            NavToggle) so this vertical clip never chops them at the rail
            edge. overscroll-y-none kills the macOS rubber-band bounce;
            scrollbar-none + scrollbarWidth hide the scrollbar across
            Firefox, modern WebKit, and older Safari (<16). */}
        {/* Note 145: the phone drawer's list fades at the bottom while more
            sits below, as the chat page's rail does (AdaptiveMobileRail). */}
        <div ref={isMobile ? attachDrawerScroller : undefined} data-sidebar-scroll className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-none scrollbar-none px-2${isMobile && drawerEdges.bottom ? ` ${DRAWER_MORE_BELOW_MASK}` : ''}`} style={{ scrollbarWidth: 'none' }}>
          <div ref={isMobile ? attachDrawerContent : undefined} className="grid gap-0.5">
            {/* Layout-driven groups: the user's rail layout (lib/railLayout.ts),
                starting from the shipped default. Static routes, Discover,
                Library and the installed apps are all ordinary items. Apps
                arrive in `sortedAppGroup` order (the legacy mc-app-nav-order)
                with Library-unpinned ones already filtered out, so a user with
                no stored layout sees their apps exactly as before, in the Apps
                group, and a newly installed app joins that group. */}
            {/* Note 146: the phone drawer holds the sidebar's items only, as
                the Bots page's rail does; what the desktop put in the top or
                bottom bar stays out (Search, Sessions and Account & Settings
                are always in the drawer). */}
            <PinnedRailGroups
              onNavigate={closeMobileNav}
              available={[
                // Design exploration: widgets placed in the sidebar are rows
                // like the pages, so they can sit anywhere among them. The
                // phone drawer keeps its own fixed search and account rows.
                ...(isMobile ? [] : sidebarWidgets),
                ...advertisedNavItems.filter(n => n.group === 'Main').map(n => n.id),
                'apps', 'apps-library', ...DEMO_APP_IDS, ...SAMPLE_EXTRA_IDS,
                ...sortedAppGroup.map(n => n.id),
              ]}
              defaultGroup={railDefaultGroup}
              // Note 91: Discover switched off in Settings closes up, no hole.
              skip={discoverInRail ? undefined : (id => id === 'apps')}
              collapsed={railNarrow}
              meta={id => {
                if (id === 'apps') return { label: i18nT('nav.discover'), icon: <Compass size={20} /> }
                if (id === 'apps-library') return { label: i18nT('nav.library'), icon: <LayoutGrid size={20} /> }
                if (isDemoApp(id) || isSampleExtra(id)) return demoAppMeta(id)
                if (isWindowToggle(id)) return shellItemMeta(id)
                // Note 140: Task Runner's clipboard in option 3's palette and drawing too.
                if (id === 'projects') { const m = shellItemMeta(id, 20); if (m) return { label: m.label, icon: m.icon } }
                const n = advertisedNavItems.find(x => x.id === id) ?? allAppGroup.find(x => x.id === id)
                return n ? { label: surfaceLabel(n), icon: n.icon } : null
              }}
              // Checkpoint 80 (notes 173, 182): the open app stays past the
              // Apps fold, and a hidden app's badge puts a dot on Show more.
              isActive={id => {
                if (id === 'apps') return discoverNavActive
                if (id === 'apps-library') return libraryNavActive
                if (id === CREW_BOARD_ITEM) return activePath === '/crew-board'
                const n = advertisedNavItems.find(x => x.id === id) ?? sortedAppGroup.find(x => x.id === id)
                return !!n && navRowActive(n.path)
              }}
              hasBadge={id => (SAMPLE_BADGES?.[id] ?? 0) > 0 || (id.startsWith('app-') && (railAppBadges[id.slice(4)] ?? 0) > 0)}
              unpinnedApps={allAppGroup.filter(a => !sortedAppGroup.some(v => v.id === a.id)).map(a => a.id)}
              isApp={id => !railDefaultIsStatic(id) && allAppGroup.some(a => a.id === id)}
              setAppPinned={(id, pinned) => { if (readAppNavHidden().has(id) === pinned) toggleAppNavHidden(id) }}
              renderItem={(id, label, covered, expanded = false) => {
                const narrow = railNarrow && !expanded
                // A window toggle in the sidebar (the terminal): a row in the column.
                if (isWindowToggle(id)) return <SidebarTools shell={shell} collapsed={narrow} only={id} />
                if (isWidgetItem(id)) return (
                  // The row drags the widget (dnd-kit), so the widget's own
                  // native drag is off inside it. While editing, presses pass
                  // through the widget to the row: a menu trigger ("You",
                  // remote Crews) would otherwise take the press to open its
                  // menu, and the row never starts dragging.
                  <DragOwnedByParent.Provider value>
                    <div className={`${narrow ? 'flex justify-center' : 'w-full [&>div]:w-full'} ${layoutEditing ? '[&_*]:pointer-events-none' : ''}`}>
                      <ShellWidget id={id} zone="sidebar" shell={shell} collapsed={narrow} />
                    </div>
                  </DragOwnedByParent.Provider>
                )
                // Note 56: main's "Show Discover in the sidebar" still hides it.
                if (id === 'apps') return !discoverInRail ? null : (
                  <NavItem
                    navId="apps"
                    path="/apps"
                    label={label ?? i18nT('nav.discover')}
                    icon={<Compass size={20} />}
                    active={discoverNavActive}
                    collapsed={narrow}
                    onClick={closeMobileNav}
                    badge={<NavBadge navId="apps" collapsed={narrow} appBadges={discoverBadges} />}
                  />
                )
                if (id === NEW_BOT_ITEM) {
                  // Checkpoint 102: opens the Bots page's create card.
                  const m = demoAppMeta(id)
                  return <NavItem navId={id} path="/members?create=1" label={label ?? m.label} icon={m.icon} active={false} collapsed={narrow} onClick={closeMobileNav} />
                }
                if (id === CREW_BOARD_ITEM) {
                  // Checkpoint 66 (note 39): the board of the session on screen.
                  return <CrewBoardNavRow label={label ?? demoAppMeta(id).label} collapsed={narrow} active={activePath === '/crew-board'} onNavigate={closeMobileNav} />
                }
                if (isDemoApp(id) || isSampleExtra(id)) {
                  // A made-up item (prototype only). The sample apps open
                  // Discover and read as pinned: a small pin on hover. Feature 2
                  // is a placeholder that opens nothing.
                  const m = demoAppMeta(id)
                  const feature = id === FEATURE2_ITEM
                  return (
                    // Note 93: main's pop-out button on hover, as installed apps have, not a pin glyph.
                    <div className={`relative group/approw ${!feature && !narrow && !layoutEditing && !isMobile ? '[&>.nav-item]:pr-9' : ''}`}>
                      <NavItem navId={id} path={feature ? '#' : '/apps'} label={label ?? m.label} icon={m.icon} active={false} collapsed={narrow} onClick={closeMobileNav} badge={<SampleAppMarks id={id} collapsed={narrow} />} {...(feature ? { onClickOverride: () => {} } : {})} />
                      {!feature && !narrow && !layoutEditing && !isMobile && (
                        <AppRowPopoutAction route="/apps" label={label ?? m.label} active={false} />
                      )}
                    </div>
                  )
                }
                if (id === 'apps-library') return (
                  <NavItem
                    navId="apps-library"
                    path="/apps/library"
                    label={label ?? i18nT('nav.library')}
                    icon={<LayoutGrid size={20} />}
                    active={libraryNavActive}
                    collapsed={narrow}
                    onClick={closeMobileNav}
                  />
                )
                const n = advertisedNavItems.find(x => x.id === id) ?? sortedAppGroup.find(x => x.id === id)
                if (!n) return null
                // Note 55: starred Bots sit under the Bots row, wherever it is
                // in the sidebar; not a movable item of their own.
                // Checkpoint 99: a bare sidebar (pickedTemplate.ts) draws Bots
                // alone, without the starred Bots section under it.
                // Checkpoint 108: lying on the top or bottom edge the row holds icons
                // only (JetBrains tool window bar), so the starred Bots list is
                // left out there; the Bots page still lists them.
                if (id === botsHostId && !layoutEditing && !lyingRail && (!bare || isFirstStart())) return (
                  <>
                    {renderNavRow(n, label, covered, expanded)}
                    <div className="-mx-2"><DockMatesSection collapsed={narrow} isMobile={isMobile} sectionOpen={matesSectionOpen} onToggleSection={toggleMatesSection} onNavigate={closeMobileNav} onDragActiveChange={() => {}} /></div>
                  </>
                )
                // An installed app keeps main's pop-out action beside its row.
                if (!layoutEditing && !label && sortedAppGroup.some(a => a.id === id)) return renderAppRow(n, expanded)
                return renderNavRow(n, label, covered, expanded)
              }}
            />
          </div>
        </div>

        {/* Bottom-fixed: Agent Capabilities, Settings, and the community row.
            Pinned to the rail's bottom edge — the scroll region above takes
            whatever room is left. */}
        {(() => {
          // Desktop: Settings is the rail's only permanent row; Customize, phone
          // connect and the rail customize modal live in its hover flyout, and
          // the terminal + phone toggles live in the status bar
          // (statusbar/shellStatusBar.tsx). The phone drawer keeps every row.
          if (!isMobile) return (
            <div className="shrink-0 grid gap-0.5 px-2 pt-1 pb-2">
              {/* Checkpoint 97: the Default (production) frame's fixed foot:
                  phone, Customize, Account & Settings and the links row. Outside
                  edit mode the account row is drawn here (the column skips it),
                  as production draws it. */}
              {frame === 'production' && !bare && <ProductionFoot shell={shell} collapsed={railNarrow} withAccount={!layoutEditing && profilePlace === 'sidebar'} />}
              {/* Checkpoint 98: a bare sidebar draws no fixed foot; only an
                  Account & Settings brought back into it. */}
              {frame === 'production' && bare && !layoutEditing && profilePlace === 'sidebar' && <ShellProfileMenu shell={shell} collapsed={railNarrow} />}
              {/* Design exploration: terminal, phone, feedback and focus mode
                  when Edit layout puts them in the sidebar. Status and "You"
                  are ordinary rows now, wherever they were placed above. */}
              {/* Checkpoint 54: they are rows of the sidebar column now, above "You". */}
              {/* Design exploration: Star us, Report issue and Discord moved into
                  the profile menu's Help and community group. */}
            </div>
          )
          return (
            <div className="shrink-0 grid grid-cols-[minmax(0,1fr)] gap-0.5 px-2 pt-1 pb-2">
              {terminalEnabled && (
                <NavItem
                  path="#"
                  label={i18nT('app.terminal')}
                  icon={<SquareTerminal size={20} />}
                  /* This row TOGGLES the docked panel instead of navigating, so
                     "active" tracks the panel's open flag rather than the route.
                     Without it the row only lit on hover, leaving no indication
                     the panel below was open once the pointer moved away. */
                  active={bottomTerminalOpen || terminalPoppedOut}
                  pressed={bottomTerminalOpen || terminalPoppedOut}
                  collapsed={effectiveCollapsed}
                  onClick={closeMobileNav}
                  /* While popped out: focus only (a refused programmatic
                     focus is a harmless no-op). Explicit re-dock lives in the
                     TerminalDetachedBar below -- never a timing heuristic. */
                  onClickOverride={() => { if (terminalPoppedOut) focusTerminalPopout(); else toggleBottomTerminal(getActiveSlotProject()) }}
                  {...uiLocation('shell.terminal', preloadTerminalOnIntent)}
                />
              )}
              {/* Checkpoint 65 (note 28): Connect your phone, Customize and
                  Settings are in the You menu, so the drawer leaves them out
                  (no duplicated features); its You row below opens that menu. */}
              {/* Phone only: Search as a nav row. The bar's search square left
                  the phone (the chat page's bar has no room for it), so the nav
                  drawer — the one surface every non-chat phone page opens — is
                  where the command palette is reached; the chat page reaches it
                  from its own drawer's rail. Same label, same palette. */}
              {isMobile && (
                <NavItem
                  path="#"
                  // Note 153: "Search", as the desktop top bar and the Bots page rail.
                  label={i18nT('nav.search_placeholder')}
                  icon={<SearchIcon size={20} />}
                  active={false}
                  collapsed={effectiveCollapsed}
                  onClick={closeMobileNav}
                  onClickOverride={commandPalette.openPalette}
                  navId="search"
                  {...uiLocation('shell.menu-search')}
                />
              )}
              {/* Round 1: no Edit layout on the phone. Editing happens on the
                  desktop or the web; the phone shows the result. */}
              {/* Phone only: the capsule's quiet "Sign in to Kiro" segment. */}
              {isMobile && kiroSignInPrompt && (
                <NavItem
                  path="#"
                  label={i18nT('components.kasLogin.sign_in_to_kiro')}
                  icon={<KeyRound size={20} />}
                  active={false}
                  collapsed={effectiveCollapsed}
                  onClick={closeMobileNav}
                  onClickOverride={openKiroSignIn}
                  navId="kiro-sign-in"
                />
              )}
              <ShellProfileMenu shell={shell} collapsed={effectiveCollapsed} />
              {/* Note 146: Star us, Report issue and Discord are in the You
                  menu (Account & Settings), so the drawer's foot leaves them out. */}
            </div>
          )
        })()}
        </>)
        return isMobile ? (
          <>
            {mobileNavMounted && (
              /* mt-2, unlike the desktop rail's mt-0: this form is `fixed` to the
                 VIEWPORT top rather than sitting in the grid row below the
                 topbar, so mt-0 pressed the card's rounded top edge flat against
                 the screen while mx-2/mb-2 inset the other three sides. Matching
                 the 8px inset on all four keeps the drawer reading as one
                 floating card. `top-0 bottom-0` with both margins resolves the
                 height to viewport-16px, so nothing is clipped. */
              /* motion.nav, like the sessions drawer and the right overlay: a
                 drag writes `mobileNavX` directly and ONLY a live binding paints
                 those frames. A plain <nav> reading `mobileNavX.get()` at render
                 time was correct while the tap was this panel's only mover —
                 a MotionValue deliberately does not re-render React, so once the
                 drawer gained a gesture the panel froze after the single
                 re-render the lock happens to cause, and moved only on release
                 when the settle took over. The settle still runs on the
                 COMPOSITOR through mobileNavPanelRef; framer and that animation
                 coexist here exactly as they do for the other two panels,
                 because `takeOverDrawer` adopts and cancels whatever is running
                 before either one writes. */
              <motion.nav
                key="mobile-nav-drawer"
                ref={mobileNavPanelRef}
                style={{ width: MOBILE_NAV_WIDTH, x: mobileNavX }}
                className="bg-bg-elevated border border-border rounded-xl flex flex-col mx-2 mt-2 mb-2 shadow-sm z-50 overflow-hidden fixed top-safe left-safe bottom-safe"
                role="navigation"
                aria-label={i18nT('app.main_navigation')}
                // Drawn over the page with a scrim behind it: while OPEN a chat
                // transcript under it is not on screen (see paneVisibility,
                // #23564). It stays mounted through its slide-out, which no
                // longer counts as covering.
                {...(mobileNavOpen ? coversPaneProps : {})}
              >
                {navBody}
              </motion.nav>
            )}
          </>
        ) : (
          // The rail's right-click is mouse-only by nature (see onContextMenu).
          // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
          <nav
            ref={railPeekSurface}
            className={`focus-chrome-rail relative bg-bg-elevated border border-border rounded-xl flex flex-col mx-2 mt-0 mb-2 shadow-sm z-50 overflow-hidden ${stripOpens ? 'cursor-pointer' : ''}`}
            data-strip-opens={stripOpens || undefined}
            // Checkpoint 99 (1c): this bar's window edge, and its move grip's bar.
            data-move-bar="sidebar"
            data-edge={barEdges.sidebar}
            // Focus mode: same overlay treatment as the header. The rail's own
            // `mx-2` means translateX(-100%) would leave its 8px left margin
            // showing as a sliver, hence the extra 12px of travel. Width has to
            // become explicit — out of the grid there is no track to fill — and
            // it is the rail TRACK minus the 16px of horizontal margin, so the
            // overlay is exactly as wide as the docked rail would have been at
            // the user's current collapse state.
            style={focusActive
              ? {
                position: 'absolute',
                left: 0,
                top: FOCUS_INSET,
                bottom: 0,
                width: railWidthFor({ isMobile: false, collapsed: effectiveCollapsed }) - 16,
                zIndex: 62,
                transform: railPeek.open ? 'translateX(0)' : 'translateX(calc(-100% - 12px))',
                transition: 'transform 200ms cubic-bezier(0.2, 0, 0, 1)',
                pointerEvents: railPeek.open ? 'auto' : 'none',
              }
              // Round 1: the full-width top bar sits above the sidebar again.
              : { gridArea: 'nav', width: 'auto' }}
            role="navigation"
            aria-label={i18nT('app.main_navigation')}
            // Anywhere on the rail opens the rail's own menu, not the OS one.
            // Mouse-only by nature; keyboard users reach the same menu with
            // Shift+F10 / the Menu key on any rail row.
            onContextMenu={forwardRailContextMenu}
            // Checkpoint 118 (Muna): the collapsed strip on the left or right
            // edge, outside edit mode: a click on any empty part opens the
            // full sidebar. A click on an item (a link, a button, anything
            // with a role or a Tab stop) does what it always did.
            onClick={stripOpens ? e => {
              const nav = e.currentTarget
              const t = e.target as Element
              if (!nav.contains(t)) return
              const hit = t.closest('a, button, input, select, textarea, label, [role], [tabindex]')
              if (hit && hit !== nav) return
              toggleNav()
            } : undefined}
            // Design exploration: while editing the layout, a drop anywhere on
            // the sidebar (not only over its groups) pins the item there.
            {...railWideDropProps}
            {...hiddenChromeProps(focusActive && !railPeek.open && focusChromeInert)}
            {...(focusActive ? railPeek.surfaceProps : {})}
          >
            {/* Checkpoint 118: the strip's open action, named for screen
                readers. Out of the Tab order: the logo or expand button is
                the keyboard's way, as before. */}
            {stripOpens && (
              <button type="button" tabIndex={-1} className="sr-only" aria-label={i18nT('app.expand_sidebar')} onClick={toggleNav} data-testid="rail-strip-expand" />
            )}
            {/* Design exploration: the drafting grid while dragging is drawn
                by the sidebar's row column itself (sidebarColumn.tsx). */}
            {navBody}
          </nav>
        )
      })()}
    </NavRowLayoutKey.Provider>
  )
}
