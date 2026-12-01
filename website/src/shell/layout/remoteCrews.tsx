/**
 * Remote Crews switcher (design exploration): one control for picking which
 * Crew you are working in, wherever Edit layout puts it.
 *
 * Checkpoint 64 (note 14): drawn as Crew main's Crew tabs (#41822, #38293,
 * #39206). The Crew on screen leads as a selected tab, Local and the pinned
 * Crews follow as tabs, and a caret opens the menu: every Crew, then "Add
 * remote crew" and "Settings". With no remote Crew the control is a single
 * "+" with the same menu. Unlike main, it is a movable layout item, so it
 * also draws in the sidebar (a full-width tab row) and as an icon in the
 * collapsed sidebar.
 *
 * The prototype adds one sample remote Crew, pinned, so the tabs show even
 * when no real remote exists. It is not connected: choosing it only marks
 * its tab as on screen (the page stays the local one).
 *
 * `RemoteCrewList` is the same list as plain rows, for the profile menu's
 * "Switch remote…" dialog.
 *
 * Data and switching are the shipped ones: the shared ['instances'] query,
 * `visibleInstanceTabs` for which Crews have an entry, and `useSelectInstance`
 * (the hook the switcher and the ⌘/Ctrl+digit chord share).
 */
import { useMemo, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Home, Plus, Server, Settings2 } from 'lucide-react'

import { api, type InstanceView } from '../../api/client'
import { visibleInstanceTabs } from '../../components/InstanceTabBar'
import { settingsPath } from '../../components/settingsPath'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '../../components/ui/dropdown-menu'
import { useSelectInstance } from '../../hooks/useSelectInstance'
import { i18nT } from '../../i18n/t'
import { isEmbeddedPane } from '../../lib/embedded'
import { useAppSelector } from '../../store'
import { surfaceLabel } from '../../surfaces/registry'
import { isInstancesDisabledError } from '../../utils/instancesDisabled'
import { NAV_ITEMS } from '../nav/navItems'

interface CrewRow { id: string | null; name: string; detail: string; state?: string; pinned?: boolean }

/** The prototype's sample remote Crew (sample data, like the pinned sample
 *  apps): shown outside the test runner only. */
const IN_TEST = import.meta.env?.MODE === 'test'
export const SAMPLE_CREW_ID = 'prototype:sample-crew'
let sampleCrewOn = !IN_TEST
/** Tests turn the sample Crew on to reach the tabs (review item 2, note 30). */
export function setSampleCrewEnabled(on: boolean): void { sampleCrewOn = on; sampleListeners.forEach(l => l()) }
const sampleCrew = (): CrewRow => ({ id: SAMPLE_CREW_ID, name: i18nT('nav.prototype_sample_crew'), detail: 'dev-box.example.com', state: 'connected', pinned: true })

/* Whether the sample Crew's tab is the one on screen; shared by every copy of
   the switcher (one per place it is drawn) for the tab's life. */
let sampleOn = false
const sampleListeners = new Set<() => void>()
function setSampleOn(on: boolean): void {
  if (sampleOn === on) return
  sampleOn = on
  sampleListeners.forEach(l => l())
}
const subscribeSample = (l: () => void) => { sampleListeners.add(l); return () => { sampleListeners.delete(l) } }
const useSampleOn = () => useSyncExternalStore(subscribeSample, () => sampleOn)

/** The Crews you can switch to: Local first, then each remote with an entry. */
function useCrews() {
  const embedded = isEmbeddedPane()
  const query = useQuery({ queryKey: ['instances'], queryFn: () => api.listInstances(), enabled: !embedded })
  const warm = useAppSelector(s => s.instances?.warm ?? {})
  const realActive = useAppSelector(s => s.instances?.activeId ?? null)
  const sample = useSampleOn()
  const instances = useMemo<InstanceView[]>(() => query.data?.instances ?? [], [query.data?.instances])
  const { selectInstance: selectReal } = useSelectInstance(instances)
  const rows = useMemo<CrewRow[]>(() => [
    { id: null, name: i18nT('components.instanceTabBar.local'), detail: i18nT('components.instanceTabBar.local_dashboard'), pinned: true },
    ...visibleInstanceTabs(instances, warm).map(inst => ({
      id: inst.id,
      name: inst.name,
      detail: (inst.connection_method === 'ssm' ? inst.ssm_target : inst.ssh_host) ?? '',
      state: inst.status?.state,
    })),
    ...(sampleCrewOn ? [sampleCrew()] : []),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [instances, warm, sample])
  // A real remote on screen (chosen by the ⌘/Ctrl+digit chord, say) wins.
  const activeId = realActive ?? (sample && sampleCrewOn ? SAMPLE_CREW_ID : null)
  const selectInstance = (id: string | null) => {
    if (id === SAMPLE_CREW_ID) { setSampleOn(true); selectReal(null); return }
    setSampleOn(false)
    selectReal(id)
  }
  // Remote Crews turned off on this Crew: the list is Local alone, plus "Add
  // remote crew". The switcher still shows (design exploration: it is a
  // default shell item, so a drop must always draw it); only a remote pane
  // embedded in another Crew's window, which has its own switcher, hides it.
  const remotesOff = isInstancesDisabledError(query.error)
  return { rows, activeId, selectInstance, disabled: embedded, remotesOff }
}

const dotCls = (state?: string) =>
  state === 'connected' ? 'bg-[var(--ok)]' : state === 'connecting' ? 'bg-[var(--warn)]' : 'bg-[var(--danger)]'

function CrewIcon({ row }: { row: CrewRow }) {
  if (row.id === null) return <Home size={14} aria-hidden="true" />
  return <span className={`w-2 h-2 rounded-full shrink-0 ${dotCls(row.state)}`} aria-hidden="true" />
}

/** The menu's rows: every Crew, then main's two actions (#41822). */
function CrewMenuItems({ rows, activeId, onSelect }: { rows: CrewRow[]; activeId: string | null; onSelect: (id: string | null) => void }) {
  const navigate = useNavigate()
  const settings = NAV_ITEMS.find(n => n.id === 'settings')
  const openRemoteSettings = () => navigate(settingsPath({ tab: 'instances' }))
  return (
    <>
      {rows.map((r, i) => (
        <div key={r.id ?? 'local'}>
          {/* Local is this computer, not a crew: a rule sets it apart (main). */}
          {i === 1 && <DropdownMenuSeparator />}
          <DropdownMenuItem onSelect={() => onSelect(r.id)} className="flex items-center gap-2">
            <span className="w-4 flex items-center justify-center shrink-0 text-muted"><CrewIcon row={r} /></span>
            <span className="flex-1 min-w-0">
              <span className="block truncate text-[13px]">{r.name}</span>
              {r.detail && <span className="block truncate text-[11px] text-muted">{r.detail}</span>}
            </span>
            {r.id === activeId && <Check size={14} aria-hidden="true" className="shrink-0 text-accent" />}
          </DropdownMenuItem>
        </div>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={openRemoteSettings} className="flex items-center gap-2">
        <span className="w-4 flex items-center justify-center shrink-0 text-muted"><Plus size={14} aria-hidden="true" /></span>
        <span className="text-[13px]">{i18nT('pages.settings.instancesPanel.add_remote_crew')}</span>
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={openRemoteSettings} className="flex items-center gap-2">
        <span className="w-4 flex items-center justify-center shrink-0 text-muted"><Settings2 size={14} aria-hidden="true" /></span>
        <span className="text-[13px]">{settings ? surfaceLabel(settings) : ''}</span>
      </DropdownMenuItem>
    </>
  )
}

/** One Crew as a tab (main's SwitcherChip): the one on screen is selected. */
/** Note 31: the selected tab gives up width first (its name truncates), so
 *  the row never spills out of the sidebar; the others keep theirs. */
function CrewTab({ row, active, onSelect }: { row: CrewRow; active: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      aria-label={row.name}
      title={row.detail || row.name}
      data-testid="crew-tab"
      className={`flex items-center gap-1.5 h-6 px-2 rounded-md text-[12px] whitespace-nowrap transition-colors border cursor-pointer ${active ? 'min-w-[calc(4ch+30px)] shrink' : 'shrink-0'} ${active ? 'bg-accent-subtle text-accent font-bold border-transparent' : 'border-border bg-transparent text-text hover:bg-bg-hover'}`}
    >
      {row.id === null ? <Home size={12} aria-hidden="true" className="shrink-0" /> : <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls(row.state)}`} aria-hidden="true" />}
      <span className="min-w-0 truncate max-w-[140px]">{row.name}</span>
    </button>
  )
}

const squareBtn = 'relative flex items-center justify-center h-6 w-6 shrink-0 rounded-md border border-border bg-transparent text-muted transition-colors hover:bg-bg-hover hover:text-text cursor-pointer'

/** The switcher control. `shape`: tabs, or icon only (collapsed sidebar). */
export function RemoteCrewSwitcher({ shape = 'chip', fill = false }: { shape?: 'chip' | 'icon'; fill?: boolean }) {
  const { rows, activeId, selectInstance, disabled } = useCrews()
  if (disabled) return null
  const active = rows.find(r => r.id === activeId) ?? rows[0]
  const label = i18nT('components.instanceTabBar.switch_crew')
  const menu = (
    <DropdownMenuContent align="start" className="min-w-[240px] max-w-[340px]" aria-label={i18nT('components.instanceTabBar.instances')}>
      <CrewMenuItems rows={rows} activeId={active.id} onSelect={selectInstance} />
    </DropdownMenuContent>
  )
  if (shape === 'icon') {
    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`${label}: ${active.name}`}
            title={`${label}: ${active.name}`}
            className="relative mx-auto flex items-center justify-center w-9 h-8 rounded-lg border border-border bg-bg text-muted hover:text-text cursor-pointer"
          >
            <Server size={15} aria-hidden="true" />
            {active.id !== null && <span className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${dotCls(active.state)}`} aria-hidden="true" />}
          </button>
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    )
  }
  // No remote Crew: main's single "+", whose menu holds Local and the actions.
  if (rows.length === 1) {
    const add = i18nT('pages.settings.instancesPanel.add_remote_crew')
    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={add} title={add} data-testid="crew-switcher-add" className={squareBtn}>
            <Plus size={14} aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    )
  }
  // The Crew on screen leads, then Local and the pinned Crews (main's order).
  const others = rows.filter(r => r.pinned && r.id !== active.id)
  return (
    <div data-testid="crew-tabs" className={`flex items-center gap-1 min-w-0 overflow-hidden ${fill ? 'w-full' : ''}`}>
      <CrewTab row={active} active onSelect={() => {}} />
      {others.map(r => <CrewTab key={r.id ?? 'local'} row={r} active={false} onSelect={() => selectInstance(r.id)} />)}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={label} title={label} className={squareBtn}>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        {menu}
      </DropdownMenu>
    </div>
  )
}

/** The same Crews as plain rows, for the profile menu's "Switch remote…" dialog. */
export function RemoteCrewList({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate()
  const { rows, activeId, selectInstance } = useCrews()
  return (
    <div role="list" aria-label={i18nT('components.instanceTabBar.instances')} className="flex flex-col gap-0.5">
      {rows.map(r => (
        <button
          key={r.id ?? 'local'}
          type="button"
          role="listitem"
          aria-current={r.id === activeId ? 'true' : undefined}
          onClick={() => { selectInstance(r.id); onDone() }}
          className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border-none text-left cursor-pointer ${r.id === activeId ? 'bg-bg-hover text-text' : 'bg-transparent text-text hover:bg-bg-hover'}`}
        >
          <span className="w-4 flex items-center justify-center shrink-0 text-muted"><CrewIcon row={r} /></span>
          <span className="flex-1 min-w-0">
            <span className="block truncate text-sm">{r.name}</span>
            {r.detail && <span className="block truncate text-[12px] text-muted">{r.detail}</span>}
          </span>
          {r.id === activeId && <Check size={15} aria-hidden="true" className="shrink-0 text-accent" />}
        </button>
      ))}
      <button
        type="button"
        onClick={() => { onDone(); navigate(settingsPath({ tab: 'instances' })) }}
        className="mt-1 flex items-center gap-2.5 px-2.5 py-2 rounded-lg border-none bg-transparent text-left text-sm text-muted hover:text-text hover:bg-bg-hover cursor-pointer"
      >
        <span className="w-4 flex items-center justify-center shrink-0"><Plus size={15} aria-hidden="true" /></span>
        {i18nT('pages.settings.instancesPanel.add_remote_crew')}
      </button>
    </div>
  )
}
