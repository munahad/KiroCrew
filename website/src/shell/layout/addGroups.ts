/**
 * Checkpoint 66 (note 37): the groups every "add an item" list shows: option
 * 1's "+" lists and option 3's palette. Tools, Pages, Apps, Bots (all of
 * them), then Recent sessions: the 5 most recent. Typing in a search finds
 * every session, under "Sessions".
 *
 * Industry pattern for a picker with a long tail (VS Code's and Slack's quick
 * pickers): a short Recent group, and search for the rest.
 */
import { compareText } from '../../i18n/format'
import { i18nT } from '../../i18n/t'

export type AddGroup = 'tools' | 'pages' | 'apps' | 'bots' | 'sessions'
export const ADD_GROUP_ORDER: readonly AddGroup[] = ['tools', 'pages', 'apps', 'bots', 'sessions']
/** How many sessions show before a search. */
export const RECENT_SESSIONS = 5

const TITLE: Record<AddGroup, string> = {
  tools: 'nav.layout_cat_tools',
  pages: 'nav.layout_cat_pages',
  apps: 'nav.layout_cat_apps',
  bots: 'nav.layout_cat_mates',
  sessions: 'nav.layout_cat_sessions',
}

export interface Groupable { id: string; label: string; group: AddGroup; recency?: number }
export interface AddSection<T> { group: AddGroup; title: string; items: T[] }

/** When a session was last active, for "Recent" (0: never). */
export function sessionRecency(s: { last_activity_ts?: string; last_ts?: string; created?: string }): number {
  return Date.parse(s.last_activity_ts ?? s.last_ts ?? s.created ?? '') || 0
}

/** The items matching `query`, in their groups and order. Without a query,
 *  sessions are cut to the most recent few. Empty groups are left out. */
export function groupForAdd<T extends Groupable>(items: readonly T[], query: string): AddSection<T>[] {
  const q = query.trim().toLowerCase()
  const hits = q ? items.filter(x => x.label.toLowerCase().includes(q)) : items
  const out: AddSection<T>[] = []
  for (const group of ADD_GROUP_ORDER) {
    let list = hits.filter(x => x.group === group)
    if (group === 'sessions') {
      list = [...list].sort((a, b) => (b.recency ?? 0) - (a.recency ?? 0))
      if (!q) list = list.slice(0, RECENT_SESSIONS)
    } else {
      list = [...list].sort((a, b) => compareText(a.label, b.label))
    }
    if (list.length === 0) continue
    out.push({ group, title: i18nT(group === 'sessions' && !q ? 'nav.layout_recent_sessions' : TITLE[group]), items: list })
  }
  return out
}
