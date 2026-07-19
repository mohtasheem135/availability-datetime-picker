'use client'

/**
 * SSR-safe media-query hooks, self-contained so the package has no
 * dependency on app hooks. Servers render the fallback (desktop / hover);
 * the client corrects on hydration if needed.
 */
import { useMemo, useSyncExternalStore } from 'react'

/**
 * One MediaQueryList per query for the page. `matchMedia` allocates a live
 * object on every call, and `getSnapshot` is read more than once per render.
 */
const mqlCache = new Map<string, MediaQueryList>()

function getMql(query: string): MediaQueryList {
  let mql = mqlCache.get(query)
  if (!mql) {
    mql = window.matchMedia(query)
    mqlCache.set(query, mql)
  }
  return mql
}

const serverSnapshot = () => false

export function useMediaQuery(query: string): boolean {
  // Both must keep a stable identity: useSyncExternalStore re-subscribes
  // whenever `subscribe` changes, so an inline arrow tears down and re-adds
  // the listener on every render.
  const [subscribe, getSnapshot] = useMemo(
    () =>
      [
        (onStoreChange: () => void) => {
          const mql = getMql(query)
          mql.addEventListener('change', onStoreChange)
          return () => mql.removeEventListener('change', onStoreChange)
        },
        () => getMql(query).matches,
      ] as const,
    [query],
  )

  return useSyncExternalStore(subscribe, getSnapshot, serverSnapshot)
}

export function useIsBelowBreakpoint(breakpointPx: number): boolean {
  return useMediaQuery(`(max-width: ${breakpointPx - 1}px)`)
}

/** True on devices with a real hover pointer (mouse/trackpad). */
export function useCanHover(): boolean {
  return useMediaQuery('(hover: hover)')
}
