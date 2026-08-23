/**
 * Vendored minimal icons: the package ships its own SVGs rather than
 * depending on an icon library, so consumers inherit no icon-set dependency.
 */
import * as React from 'react'

interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number
}

function base(size: number | undefined, props: IconProps) {
  return {
    width: size ?? 16,
    height: size ?? 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    ...props,
  }
}

export function CalendarIcon({ size, ...props }: IconProps) {
  return (
    <svg {...base(size, props)}>
      <rect x='3' y='4' width='18' height='18' rx='2' />
      <path d='M16 2v4M8 2v4M3 10h18' />
    </svg>
  )
}

export function ClockIcon({ size, ...props }: IconProps) {
  return (
    <svg {...base(size, props)}>
      <circle cx='12' cy='12' r='10' />
      <path d='M12 6v6l4 2' />
    </svg>
  )
}

const CHEVRON_PATH = {
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
} as const

export function ChevronIcon({
  size,
  direction = 'right',
  ...props
}: IconProps & { direction?: keyof typeof CHEVRON_PATH }) {
  return (
    <svg {...base(size, props)}>
      <path d={CHEVRON_PATH[direction]} />
    </svg>
  )
}

export function InfoIcon({ size, ...props }: IconProps) {
  return (
    <svg {...base(size, props)}>
      <circle cx='12' cy='12' r='10' />
      <path d='M12 16v-4M12 8h.01' />
    </svg>
  )
}

export function CloseIcon({ size, ...props }: IconProps) {
  return (
    <svg {...base(size, props)}>
      <path d='M18 6 6 18M6 6l12 12' />
    </svg>
  )
}
