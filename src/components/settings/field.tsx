import { useId, type ReactNode } from 'react'
import { InfoTip } from '../Popover'

export const fieldClass =
  'mt-1 block min-h-11 w-full field bg-card px-3 text-base font-normal placeholder:text-muted'

/** A labelled control with an explanation behind (!). */
export function Field({
  label,
  tip,
  children,
}: {
  label: string
  tip: ReactNode
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div>
      <div className="flex items-center text-sm font-medium">
        <label htmlFor={id}>{label}</label>
        <InfoTip about={label}>{tip}</InfoTip>
      </div>
      {children(id)}
    </div>
  )
}
