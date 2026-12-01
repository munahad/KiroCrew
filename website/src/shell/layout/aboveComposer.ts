import { useEffect, useState } from 'react'

/** Note 85: how far from the window's bottom a message must sit so it never
 *  covers the chat composer: just above it when one is on screen, else `base`. */
export function useAboveComposer(base: string, on = true): string {
  const bottom = useComposerClearance(on)
  return `max(${base}, ${bottom}px)`
}

function useComposerClearance(on: boolean): number {
  const [bottom, setBottom] = useState(0)
  useEffect(() => {
    if (!on) return
    const measure = () => {
      const boxes = [...document.querySelectorAll<HTMLElement>('[data-testid="composer-dock"], [data-testid="input-wrapper"]')]
        .map(el => el.getBoundingClientRect())
        .filter(r => r.height > 0 && r.top < window.innerHeight)
      const top = boxes.length ? Math.min(...boxes.map(r => r.top)) : window.innerHeight
      setBottom(Math.max(0, Math.round(window.innerHeight - top + 8)))
    }
    measure()
    window.addEventListener('resize', measure)
    // shortcut: a short poll catches the composer growing or moving (a panel
    // opening); fine for a message that lives a few seconds.
    const t = window.setInterval(measure, 400)
    return () => { window.removeEventListener('resize', measure); window.clearInterval(t) }
  }, [on])
  return bottom
}
