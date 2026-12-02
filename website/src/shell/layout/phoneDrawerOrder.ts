/**
 * Checkpoint 72 (note 118, phone note 70 option B): the phone drawer follows
 * the desktop sidebar. The desktop sidebar writes the rows it draws, in order,
 * here; the phone drawer reads them. Removed items are gone, added Bots and
 * sessions show, and the order matches. Search, Sessions and Account &
 * Settings are always in the drawer (App.tsx adds them).
 *
 * shortcut: the list is the one the desktop last drew on this browser, so a
 * phone that never showed the desktop layout falls back to the fixed drawer;
 * a shared layout store would replace this once layouts sync per account.
 */
import { safeGetItem, safeSetItem } from '../../utils/safeStorage'

const KEY = 'mc-phone-drawer-order'
const EVENT = 'mc:phone-drawer-order'

export function writePhoneDrawerOrder(ids: readonly string[]): void {
  const next = JSON.stringify(ids)
  if (safeGetItem(KEY) === next) return
  safeSetItem(KEY, next)
  window.dispatchEvent(new Event(EVENT))
}

export function readPhoneDrawerOrder(): string[] | null {
  try {
    const v = JSON.parse(safeGetItem(KEY) ?? 'null') as unknown
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null
  } catch {
    return null
  }
}
