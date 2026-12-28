/**
 * The picked layout template's name (checkpoint 93), readable without the
 * toolbar's module, so the bars and the sidebar can ask it (checkpoint 98).
 * toolbarEdit.tsx writes it.
 */
import { useEffect, useState } from 'react'

import { i18nT } from '../../i18n/t'
import { safeGetItem } from '../../utils/safeStorage'

export const PICKED_KEY = 'mc-layout-template-picked'
export const PICKED_EVENT = 'mc:layout-template-picked'

export function readPickedName(): string | null {
  try {
    const v = JSON.parse(safeGetItem(PICKED_KEY) ?? 'null') as { name?: unknown } | null
    return v && typeof v.name === 'string' ? v.name : null
  } catch {
    return null
  }
}

/** Checkpoint 98 (Muna): an area the picked "All in" template emptied, and
 *  an item brought back, holds only its items: no fixed rows, headers, "+",
 *  footer links or collapse button. All in top bar: the sidebar and the
 *  bottom bar. All in sidebar: the top and bottom bars. Other templates: nothing changes. */
export function useBareAreas(): { sidebar: boolean; top: boolean; bottom: boolean } {
  const [name, setName] = useState(readPickedName)
  useEffect(() => {
    const sync = () => setName(readPickedName())
    window.addEventListener(PICKED_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(PICKED_EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])
  const allTop = name === i18nT('nav.layout_tb_tpl_all_top') || name === i18nT('nav.layout_tb_tpl_compact')
  const allSide = name === i18nT('nav.layout_tb_tpl_all_side') || isFirstStart(name)
  // All in top bar empties the bottom bar too (checkpoint 94).
  // Checkpoint 102: the First experience sidebars hold only their items too.
  return { sidebar: allTop || isFirstStart(name), top: allSide, bottom: allSide || allTop }
}

/** Checkpoint 98: the bar an "All in" template is named for, where the
 *  "Add to" choice starts and which it puts first; null for other templates. */
export function allInZone(): 'top' | 'sidebar' | null {
  const name = readPickedName()
  if (name === i18nT('nav.layout_tb_tpl_all_top') || name === i18nT('nav.layout_tb_tpl_compact')) return 'top'
  if (name === i18nT('nav.layout_tb_tpl_all_side') || isFirstStart(name)) return 'sidebar'
  return null
}

/** Checkpoint 102: the two First experience templates (sidebar only). */
export function isFirstStart(name: string | null = readPickedName()): boolean {
  return name === i18nT('nav.layout_tb_tpl_first_sessions') || name === i18nT('nav.layout_tb_tpl_first_bots')
}
