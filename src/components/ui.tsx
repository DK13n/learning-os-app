import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { InfoTip } from './Popover'

const buttonStyles = {
  primary: 'bg-accent text-on-accent hover:brightness-110',
  secondary: 'border border-line bg-card text-ink hover:bg-soft',
  danger: 'bg-bad-soft text-bad-ink hover:brightness-95',
}

export const buttonClass = (variant: keyof typeof buttonStyles = 'primary') =>
  `btn btn-${variant} inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium disabled:opacity-60 ${buttonStyles[variant]}`

export function Button({
  variant,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof buttonStyles }) {
  return <button type="button" {...props} className={`${buttonClass(variant)} ${className}`} />
}

export const iconButtonClass =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-ink'

const badgeStyles = {
  neutral: 'bg-soft text-muted',
  accent: 'bg-accent-soft text-accent-ink',
  good: 'bg-good-soft text-good-ink',
  warn: 'bg-warn-soft text-warn-ink',
}

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: keyof typeof badgeStyles
  children: ReactNode
}) {
  return (
    <span
      className={`badge inline-flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium ${badgeStyles[tone]}`}
    >
      {children}
    </span>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-lg bg-bad-soft p-3 text-sm break-words text-bad-ink">
      {children}
    </div>
  )
}

/** An on/off switch; its children say what it is for. */
export function Switch({
  isOn,
  children,
  className = '',
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'role'> & { isOn: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      {...props}
      className={`flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm disabled:opacity-60 ${className}`}
    >
      {children}
      <span
        aria-hidden
        className={`flex h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${isOn ? 'justify-end bg-accent' : 'bg-muted'}`}
      >
        <span className="size-5 rounded-full bg-white" />
      </span>
    </button>
  )
}

/** A titled group in a side pane. */
export function Section({
  title,
  tip,
  children,
}: {
  title: string
  tip?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center">
        <h3 className="text-sm font-semibold">{title}</h3>
        {tip && <InfoTip about={title}>{tip}</InfoTip>}
      </div>
      {children}
    </section>
  )
}
