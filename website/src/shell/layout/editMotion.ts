/**
 * Checkpoint 101 (Muna): motion when edit mode opens and closes, in 1a, 1b
 * and 1c (docs/edit-mode-motion-spec.md, section 5). A test switch in the
 * grey band picks one of two versions:
 *  - Subtle: the edit look, grid, toolbar and lock fade in (250 ms in all),
 *    and everything fades out at once (150 ms).
 *  - Clear: the bars rise 2 px into place with a soft shadow, the toolbar
 *    slides up, grid and lock follow (350 ms in all); out in 200 ms.
 * The CSS is in editMotion.css, keyed on <html data-edit-motion="subtle |
 * clear"> with data-edit-enter while opening and data-edit-leave while
 * closing. With Reduce motion on, both are a 150 ms fade and nothing moves.
 *
 * Closing waits for its motion: setLayoutEditing(false) keeps edit mode on
 * for the leave time (lib/shellLayout.ts setLayoutLeaveDelay). Save or Cancel
 * while edit mode is still opening skips the motion and closes at once.
 * Motion is never the only sign: the edit look, the toolbar and the
 * screen-reader message stay as they were.
 */
import { useEffect, useState } from 'react'

import { readEditOption, editsOnWindow } from '../../lib/editOption'
import { LAYOUT_EDITING_EVENT as EDITING_EVENT, isLayoutEditing, setLayoutLeaveDelay } from '../../lib/shellLayout'
import { safeGetItem, safeSetItem } from '../../utils/safeStorage'
import './editMotion.css'

export type EditMotion = 'subtle' | 'clear'
export const EDIT_MOTIONS: readonly EditMotion[] = ['subtle', 'clear']
const KEY = 'mc-edit-motion'
const EVENT = 'mc:edit-motion-changed'
const IN_TEST = import.meta.env?.MODE === 'test'

/** Checkpoint 113 (Muna): the band's "Test: motion" switch is hidden for
 *  now (editOptionSwitcher.tsx). Off, edit mode plays Subtle, whatever an
 *  earlier pick stored. Set true to bring the switch and the pick back. */
export const SHOW_MOTION_SWITCH = false
export function readEditMotion(): EditMotion {
  if (!SHOW_MOTION_SWITCH) return 'subtle'
  return safeGetItem(KEY) === 'clear' ? 'clear' : 'subtle'
}
export function setEditMotion(v: EditMotion): void {
  safeSetItem(KEY, v)
  window.dispatchEvent(new Event(EVENT))
}
export function useEditMotion(): EditMotion {
  const [v, setV] = useState(readEditMotion)
  useEffect(() => {
    const sync = () => setV(readEditMotion())
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [])
  return v
}

const reduced = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
const ENTER_MS: Record<EditMotion, number> = { subtle: 250, clear: 350 }
const LEAVE_MS: Record<EditMotion, number> = { subtle: 150, clear: 200 }
const onWindow = () => editsOnWindow(readEditOption())

let enterTimer = 0
let wasEditing = false
const html = () => document.documentElement

function install(): void {
  if (IN_TEST || typeof window === 'undefined') return
  window.addEventListener(EDITING_EVENT, () => {
    const now = isLayoutEditing()
    if (now === wasEditing) return
    wasEditing = now
    const el = html()
    window.clearTimeout(enterTimer)
    el.removeAttribute('data-edit-leave')
    if (!now) { el.removeAttribute('data-edit-enter'); el.removeAttribute('data-edit-motion'); return }
    if (!onWindow()) return
    const m = readEditMotion()
    el.setAttribute('data-edit-motion', m)
    el.setAttribute('data-edit-enter', '')
    enterTimer = window.setTimeout(() => el.removeAttribute('data-edit-enter'), reduced() ? 150 : ENTER_MS[m])
  })
  // How long closing waits; 0 closes at once.
  setLayoutLeaveDelay(() => {
    const el = html()
    // Still opening: jump to the end, no motion.
    if (el.hasAttribute('data-edit-enter') || !el.hasAttribute('data-edit-motion')) return 0
    const m = readEditMotion()
    el.setAttribute('data-edit-leave', '')
    return reduced() ? 150 : LEAVE_MS[m]
  })
}
install()
