'use client'

/**
 * SSR-safe media-query hooks, self-contained so the package has no
 * dependency on app hooks. Servers render the fallback (desktop / hover);
 * the client corrects on hydration if needed.
 */
import { useSyncExternalStore } from 'react'

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    onStoreChange => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onStoreChange)
      return () => mql.removeEventListener('change', onStoreChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export function useIsBelowBreakpoint(breakpointPx: number): boolean {
  return useMediaQuery(`(max-width: ${breakpointPx - 1}px)`)
}

/** True on devices with a real hover pointer (mouse/trackpad). */
export function useCanHover(): boolean {
  return useMediaQuery('(hover: hover)')
}
