'use client'

/**
 * Responsive container: Radix Popover on desktop/tablet, vaul bottom-sheets
 * on mobile. The drawer owns scroll locking — no hand-rolled locks.
 *
 * On mobile the shell is a *sequence* of sheets, not one surface: the date
 * sheet, and optionally a time sheet stacked over it. That split is
 * load-bearing rather than cosmetic — see the `handleOnly` note on `Sheet`.
 */
import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as React from 'react'
import { Drawer as DrawerPrimitive } from 'vaul'

import { PART, PickerClassNames } from './class-names'
import { cx } from './cx'
import { ChevronIcon, CloseIcon } from './icons'

/**
 * How a mobile sheet occupies the screen: `'sheet'` is a partial bottom sheet
 * with a rounded top and the page visible behind it; `'full'` is full-screen
 * and squared off. Both are fixed heights — see the note on `Sheet`.
 */
export type SheetPresentation = 'sheet' | 'full'

/**
 * Mobile-only presentation. Ignored at or above `mobileBreakpointPx`.
 *
 * Grouped rather than spread across top-level props so the mobile surface has
 * one name in every picker's API, and room to grow without adding more.
 */
export interface MobilePresentation {
  /** The date sheet. Default 'sheet'. */
  date?: SheetPresentation
  /**
   * The time step: its own sheet / full-screen page, or stacked under the
   * calendar in the date sheet. Default 'sheet'.
   *
   * `'inline'` restores the pre-1.2 single-sheet layout. It puts two
   * scrollers back inside one draggable sheet, which is why it is not the
   * default — see docs/design-decisions.md.
   */
  time?: SheetPresentation | 'inline'
  /**
   * How many months the date sheet shows at a time. The list appends another
   * page of this size as the user scrolls toward the end. Default 2.
   */
  months?: number
  /**
   * Open both sheets full-screen (`true`) or as partial sheets (`false`).
   *
   * The blunt switch for the common case, and it **wins over `date` and
   * `time`** when set — reach for those two only when the date step and the
   * time step need different heights. Leave it undefined and they decide.
   */
  fullScreen?: boolean
}

/**
 * Resolve one step's height. `fullScreen` is the override, so an integrator
 * who sets it does not also have to remember to set `date` and `time`.
 */
export function resolveSheetPresentation(
  fullScreen: boolean | undefined,
  step: SheetPresentation | undefined,
): SheetPresentation {
  if (fullScreen !== undefined) return fullScreen ? 'full' : 'sheet'
  return step ?? 'sheet'
}

/** The same, for pickers that select a date and never a time. */
export type MobileDatePresentation = Omit<MobilePresentation, 'time'>

/** A secondary sheet stacked over the primary one (the time step). */
export interface SheetStep {
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  presentation: SheetPresentation
  children: React.ReactNode
}

interface SheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Announced as the dialog's accessible name, and shown in the header. */
  title: string
  presentation: SheetPresentation
  /** Renders a back control in the header. Omit on the first step. */
  onBack?: () => void
  /** Published as `data-step` for consumer styling. */
  step: 'date' | 'time'
  /** Stacked over another sheet — vaul scales the one beneath. */
  nested?: boolean
  /** Date/time summary rendered under the header, above the scroll region. */
  summary?: React.ReactNode
  children: React.ReactNode
  contentClassName?: string
  classNames?: PickerClassNames
  phase?: string
}

function Sheet({
  open,
  onOpenChange,
  title,
  presentation,
  onBack,
  step,
  nested = false,
  summary,
  children,
  contentClassName,
  classNames,
  phase,
}: SheetProps) {
  // No internal height state: `presentation` IS the height. A sheet that the
  // viewer could resize needed one, and it made the prop a mere seed — set
  // `full` and a stray tap could still collapse it. The integrator decides.
  const partial = presentation !== 'full'
  const Root = nested ? DrawerPrimitive.NestedRoot : DrawerPrimitive.Root

  return (
    <Root
      open={open}
      onOpenChange={onOpenChange}
      // Only the handle drags the sheet. Without this, a downward swipe
      // anywhere in the content dismisses it — including inside the time
      // list, where it discarded the selection the user had just made.
      handleOnly
    >
      <DrawerPrimitive.Portal>
        <DrawerPrimitive.Overlay className='adp:fixed adp:inset-0 adp:z-50 adp:bg-black/50' />
        <DrawerPrimitive.Content
          aria-describedby={undefined}
          data-surface='drawer'
          data-presentation={presentation}
          data-step={step}
          data-phase={phase || undefined}
          // The 'bdp' class scopes the package's minimal element reset (see
          // styles/index.css): it must sit on every package-rendered root,
          // including portalled content, because the shipped sheet has no
          // preflight and must never restyle consumer elements.
          className={cx(
            'bdp adp:touch-density adp:fixed adp:inset-x-0 adp:bottom-0 adp:z-50 adp:flex adp:flex-col adp:bg-bdp-card',
            // Reserves the home-indicator inset on the SHEET, so the footer
            // pinned at its bottom edge stays tappable. Never on the footer
            // itself — see the note on the utility in theme.css.
            'adp:safe-bottom',
            // Height is DECLARED, never derived from content: a content-sized
            // sheet jumped ~190px the moment a date was picked.
            //
            // Deliberately not vaul `snapPoints`. Snap points keep the content
            // at full height and translate it down, so everything below the
            // active stop — including the footer with Clear/Done — sits off
            // screen. Measured: at a 0.6 stop the footer's bottom edge landed
            // at 929px on a 664px viewport. A fixed height keeps the footer on
            // the visible bottom edge in both presentations.
            partial
              ? 'adp:h-[85dvh] adp:rounded-t-bdp-lg'
              : 'adp:h-[100dvh] adp:rounded-t-none',
            PART.drawer,
            step === 'time' && PART.timeSheet,
            contentClassName,
            classNames?.drawer,
            step === 'time' && classNames?.timeSheet,
          )}
        >
          {/* The one drag surface (see `handleOnly`). vaul injects
              `[data-vaul-handle] { background: #e2e2e4; width: 32px }` into
              <head> at runtime — an attribute selector at the same (0,1,0)
              specificity as our unlayered utilities, added later, so it wins
              on order. The `!` is what routes the handle through
              `--bdp-border-muted-strong` (design-principles.md §2); removing
              it silently reverts the handle to vaul's grey. vaul's own
              44px hit area sits over it. */}
          <DrawerPrimitive.Handle className='adp:mt-2 adp:mb-1 adp:!w-10 adp:shrink-0 adp:!bg-bdp-border-muted-strong' />
          <div
            className={cx(
              PART.sheetHeader,
              'adp:flex adp:shrink-0 adp:items-center adp:gap-1 adp:px-2 adp:pb-1',
              classNames?.sheetHeader,
            )}
          >
            {/* Equal-basis side groups centre the title regardless of how
                many controls each side holds — the date step has no back
                button, so a single spacer would leave the title 44px left of
                centre. */}
            <div className='adp:flex adp:flex-1 adp:basis-0 adp:justify-start'>
              {onBack && (
                <button
                  type='button'
                  onClick={onBack}
                  aria-label='Back'
                  className={cx(
                    PART.sheetBack,
                    'adp:flex adp:size-bdp-control adp:shrink-0 adp:items-center adp:justify-center adp:rounded-bdp-sm adp:text-bdp-muted-foreground adp:hover:bg-bdp-accent adp:hover:text-bdp-foreground',
                    classNames?.sheetBack,
                  )}
                >
                  <ChevronIcon direction='left' size={18} />
                </button>
              )}
            </div>
            <DrawerPrimitive.Title
              className={cx(
                PART.sheetTitle,
                'adp:min-w-0 adp:truncate adp:px-1 adp:text-center adp:text-sm adp:font-bold adp:text-bdp-foreground',
                classNames?.sheetTitle,
              )}
            >
              {title}
            </DrawerPrimitive.Title>
            <div className='adp:flex adp:flex-1 adp:basis-0 adp:justify-end'>
              <button
                type='button'
                onClick={() => onOpenChange(false)}
                aria-label='Close'
                className={cx(
                  PART.sheetClose,
                  'adp:flex adp:size-bdp-control adp:shrink-0 adp:items-center adp:justify-center adp:rounded-bdp-sm adp:text-bdp-muted-foreground adp:hover:bg-bdp-accent adp:hover:text-bdp-foreground',
                  classNames?.sheetClose,
                )}
              >
                <CloseIcon size={18} />
              </button>
            </div>
          </div>
          {summary}
          {children}
        </DrawerPrimitive.Content>
      </DrawerPrimitive.Portal>
    </Root>
  )
}

interface PickerShellProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isMobile: boolean
  /**
   * Accessible name of the mobile sheet, and its header title. Required
   * because it is per-picker: one hardcoded string here announced "Select
   * trip dates" for the single-date pickers too.
   */
  title: string
  /** Anchor content (the trigger fields). Always rendered inline. */
  trigger: React.ReactNode
  children: React.ReactNode
  /** How the mobile date sheet occupies the screen. Default 'sheet'. */
  presentation?: SheetPresentation
  /** Optional second mobile step, stacked over the first. */
  timeStep?: SheetStep
  /**
   * Date/time summary for the mobile sheets — the only way to reach an
   * endpoint's time directly, since the sheet covers the trigger fields.
   */
  summary?: React.ReactNode
  contentClassName?: string
  classNames?: PickerClassNames
  /** Published as `data-phase` on both surfaces for consumer styling. */
  phase?: string
}

export function PickerShell({
  open,
  onOpenChange,
  isMobile,
  title,
  trigger,
  children,
  presentation = 'sheet',
  timeStep,
  summary,
  contentClassName,
  classNames,
  phase,
}: PickerShellProps) {
  const anchorRef = React.useRef<HTMLDivElement>(null)

  if (isMobile) {
    return (
      <>
        <div className={cx('bdp', PART.root, 'adp:contents', classNames?.root)}>
          {trigger}
        </div>
        <Sheet
          open={open}
          onOpenChange={onOpenChange}
          title={title}
          presentation={presentation}
          step='date'
          summary={summary}
          contentClassName={contentClassName}
          classNames={classNames}
          phase={phase}
        >
          {children}
        </Sheet>
        {timeStep && (
          <Sheet
            open={timeStep.open}
            onOpenChange={timeStep.onOpenChange}
            title={timeStep.title}
            presentation={timeStep.presentation}
            onBack={() => timeStep.onOpenChange(false)}
            step='time'
            nested
            summary={summary}
            classNames={classNames}
            phase={phase}
          >
            {timeStep.children}
          </Sheet>
        )}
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
