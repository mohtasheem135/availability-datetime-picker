'use client'

/**
 * Responsive container: Radix Popover on desktop/tablet, vaul bottom-sheet
 * drawer on mobile. The drawer owns scroll locking — no hand-rolled locks.
 */
import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as React from 'react'
import { Drawer as DrawerPrimitive } from 'vaul'

import { PART, PickerClassNames } from './class-names'
import { cx } from './cx'

interface PickerShellProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isMobile: boolean
  /** Anchor content (the trigger fields). Always rendered inline. */
  trigger: React.ReactNode
  children: React.ReactNode
  contentClassName?: string
  classNames?: PickerClassNames
  /** Published as `data-phase` on both surfaces for consumer styling. */
  phase?: string
}

export function PickerShell({
  open,
  onOpenChange,
  isMobile,
  trigger,
  children,
  contentClassName,
  classNames,
  phase,
}: PickerShellProps) {
  const anchorRef = React.useRef<HTMLDivElement>(null)

  // The 'bdp' class scopes the package's minimal element reset (see
  // styles/index.css): it must sit on every package-rendered root,
  // including portalled content, because the shipped sheet has no
  // preflight and must never restyle consumer elements.
  if (isMobile) {
    return (
      <>
        <div className={cx('bdp', PART.root, 'adp:contents', classNames?.root)}>
          {trigger}
        </div>
        <DrawerPrimitive.Root open={open} onOpenChange={onOpenChange}>
          <DrawerPrimitive.Portal>
            <DrawerPrimitive.Overlay className='adp:fixed adp:inset-0 adp:z-50 adp:bg-black/50' />
            <DrawerPrimitive.Content
              aria-describedby={undefined}
              data-surface='drawer'
              data-phase={phase || undefined}
              className={cx(
                'bdp adp:fixed adp:inset-x-0 adp:bottom-0 adp:z-50 adp:flex adp:max-h-[92vh] adp:flex-col adp:rounded-t-bdp-lg adp:bg-bdp-card',
                PART.drawer,
                contentClassName,
                classNames?.drawer,
              )}
            >
              <DrawerPrimitive.Title className='adp:sr-only'>
                Select trip dates
              </DrawerPrimitive.Title>
              <div className='adp:mx-auto adp:mt-2 adp:h-1.5 adp:w-10 adp:shrink-0 adp:rounded-full adp:bg-bdp-border-muted-strong' />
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
        <div ref={anchorRef} className={cx('bdp', PART.root, classNames?.root)}>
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
          data-surface='popover'
          data-phase={phase || undefined}
          className={cx(
            'bdp adp:z-50 adp:rounded-bdp-lg adp:border-bdp-border-muted adp:bg-bdp-card adp:shadow-bdp-elevated adp:outline-none',
            PART.popover,
            // Viewport-overflow fallback: scrolls only when the popover is
            // taller than the space Radix has. bdp-scroll keeps the bar thin.
            'adp:scrollbar adp:max-h-[var(--radix-popover-content-available-height)] adp:overflow-y-auto',
            'adp:data-[state=open]:animate-bdp-pop-in',
            contentClassName,
            classNames?.popover,
          )}
        >
          {children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
