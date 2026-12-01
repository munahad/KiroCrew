/**
 * Checkpoint 70 (note 63): one grey drop line for every way into the sidebar
 * outside Edit layout. The Sessions list drags inside its own dnd-kit context,
 * which the sidebar cannot listen to, so it reports the pointer here; the
 * sidebar column (sidebarColumn.tsx) draws the line and takes the drop with
 * the same rule as its own rows and a Bot dragged from the Bots page.
 */
import { useEffect, useState } from 'react'

export interface SidebarDropPreview { id: string; y: number }

const EVENT = 'mc:sidebar-drop-preview'
let preview: SidebarDropPreview | null = null

/** Where a drag from another list is over the sidebar; null when it left. */
export function setSidebarDropPreview(next: SidebarDropPreview | null): void {
  if (preview?.id === next?.id && preview?.y === next?.y) return
  preview = next
  window.dispatchEvent(new Event(EVENT))
}

export function useSidebarDropPreview(): SidebarDropPreview | null {
  const [p, setP] = useState(preview)
  useEffect(() => {
    const sync = () => setP(preview)
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [])
  return p
}

let dropper: ((id: string, y: number) => boolean) | null = null
/** The mounted sidebar column takes drops through this. */
export function registerSidebarDropper(fn: ((id: string, y: number) => boolean) | null): void { dropper = fn }
/** Drop `id` into the sidebar at pointer height `y`. False when no column is
 *  on screen (the caller then uses its old path). */
export function dropIntoSidebar(id: string, y: number): boolean {
  setSidebarDropPreview(null)
  return dropper ? dropper(id, y) : false
}
