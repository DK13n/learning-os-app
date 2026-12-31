import type { ReactNode } from 'react'

export function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rounded-xl border border-line bg-card px-3">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">{title}</summary>
      <div className="space-y-3 pb-3 text-sm">{children}</div>
    </details>
  )
}
