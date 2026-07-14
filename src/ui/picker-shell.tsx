'use client'

/**
 * Responsive container: Radix Popover on desktop/tablet, vaul bottom-sheet
 * drawer on mobile. The drawer owns scroll locking — no hand-rolled locks.
 */
import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as React from 'react'
import { Drawer as DrawerPrimitive } from 'vaul'

import { cx } from './cx'

interface PickerShellProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isMobile: boolean
  /** Anchor content (the trigger fields). Always rendered inline. */
  trigger: React.ReactNode
  children: React.ReactNode
  contentClassName?: string
}

export function PickerShell({
  open,
  onOpenChange,
  isMobile,
  trigger,
  children,
  contentClassName,
}: PickerShellProps) {
  const anchorRef = React.useRef<HTMLDivElement>(null)

  // The 'bdp' class scopes the package's minimal element reset (see
  // styles/index.css): it must sit on every package-rendered root,
  // including portalled content, because the shipped sheet has no
  // preflight and must never restyle consumer elements.
  if (isMobile) {
    return (
      <>
        <div className='bdp contents'>{trigger}</div>
        <DrawerPrimitive.Root open={open} onOpenChange={onOpenChange}>
          <DrawerPrimitive.Portal>
            <DrawerPrimitive.Overlay className='fixed inset-0 z-50 bg-black/50' />
            <DrawerPrimitive.Content
              aria-describedby={undefined}
              className={cx(
                'bdp fixed inset-x-0 bottom-0 z-50 flex max-h-[92vh] flex-col rounded-t-bdp-lg bg-bdp-card',
                contentClassName,
              )}
            >
              <DrawerPrimitive.Title className='sr-only'>
                Select trip dates
              </DrawerPrimitive.Title>
              <div className='mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-bdp-border-muted-strong' />
              {children}
            </DrawerPrimitive.Content>
          </DrawerPrimitive.Portal>
        </DrawerPrimitive.Root>
      </>
    )
  }

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <PopoverPrimitive.Anchor asChild>
        <div ref={anchorRef} className='bdp'>
          {trigger}
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align='end'
          sideOffset={8}
          collisionPadding={16}
          // The anchor holds the trigger fields, which re-target the open
          // picker (pickup ↔ return). They are "outside" the content, so
          // without this guard Radix dismisses and the field's onClick
          // instantly reopens — a visible close/open flicker.
          onInteractOutside={e => {
            if (anchorRef.current?.contains(e.target as Node)) {
              e.preventDefault()
            }
          }}
          className={cx(
            'bdp z-50 rounded-bdp-lg border-bdp-border-muted bg-bdp-card shadow-bdp-elevated outline-none',
            // Viewport-overflow fallback: scrolls only when the popover is
            // taller than the space Radix has. bdp-scroll keeps the bar thin.
            'bdp-scroll max-h-[var(--radix-popover-content-available-height)] overflow-y-auto',
            'data-[state=open]:animate-bdp-pop-in',
            contentClassName,
          )}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
