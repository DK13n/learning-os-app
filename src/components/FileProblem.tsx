import { ChevronRight } from 'lucide-react'
import { fileLabel } from '../lib/plainNames'
import type { FileProblem as Problem } from '../services/cache/db'
import { ErrorNote } from './ui'

/** Says what cannot be read; the file name and faults, for whoever repairs it, are folded away. */
export function FileProblem({ problem }: { problem: Problem }) {
  return (
    <ErrorNote>
      <p className="font-medium">{fileLabel(problem.filename)} đang bị lỗi nên chưa mở được.</p>
      <details>
        <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1">
          <ChevronRight size={16} aria-hidden className="fold" />
          Chi tiết để sửa
        </summary>
        <p className="break-all">{problem.filename}</p>
        {problem.issues.map((issue, i) => (
          <p key={i} className="break-words">
            {issue.path && <code>{issue.path}: </code>}
            {issue.message}
          </p>
        ))}
      </details>
    </ErrorNote>
  )
}
