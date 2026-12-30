import { useState } from 'react'
import type { VisualLabBlock } from '../../schemas'
import { EpsilonDelta } from '../labs/EpsilonDelta'
import { short } from '../labs/controls'
import { FunctionSequence } from '../labs/FunctionSequence'
import { SequenceLimit } from '../labs/SequenceLimit'
import { Markdown } from '../Markdown'
import { Button } from '../ui'

/** Heavy (mathjs): load through React.lazy. */

function conclusion(block: VisualLabBlock): string {
  const proof = 'Hình chỉ thử được hữu hạn trường hợp; lý do nằm ở phần chứng minh.'
  if (block.lab === 'sequence_limit' && block.params.view === 'limsup') {
    const { limsup, liminf } = block.params
    const values = `$\\limsup = ${short(limsup)}$ và $\\liminf = ${short(liminf)}$`
    return limsup === liminf
      ? `${values} bằng nhau, nên dãy **hội tụ**. ${proof}`
      : `${values} khác nhau, nên dãy **không hội tụ**. ${proof}`
  }
  const { holds, epsilon } = block.params as Exclude<typeof block.params, { view: 'limsup' }>
  const bad = `với $\\varepsilon = ${short(epsilon.default)}$`
  switch (block.lab) {
    case 'epsilon_delta':
      return holds
        ? `Phát biểu **đúng**: với mọi $\\varepsilon > 0$ đều có $\\delta$ như vậy. ${proof}`
        : `Phát biểu **sai**: ${bad}, không có $\\delta > 0$ nào đạt yêu cầu. Hình gợi ý chỗ vi phạm; hãy chứng minh nó xảy ra với mọi $\\delta$.`
    case 'sequence_limit': {
      const claim = block.params.view === 'limit' ? `hội tụ về ${short(block.params.limit)}` : 'là dãy Cauchy'
      return holds
        ? `Dãy **${claim}**: với mọi $\\varepsilon > 0$ đều có $N$ như vậy. ${proof}`
        : `Dãy **không ${claim}**: ${bad}, không có $N$ nào đạt yêu cầu. Hình chỉ xem đến $n = ${block.params.n_max}$, nên phần đuôi trông ổn vẫn có thể đánh lừa.`
    }
    case 'function_sequence':
      return holds
        ? `Dãy hàm **hội tụ đều**: với mọi $\\varepsilon > 0$ có một $N$ dùng được cho mọi $x$. ${proof}`
        : `Dãy hàm **không hội tụ đều**: ${bad}, không có $N$ nào dùng được cho mọi $x$. Hãy chứng minh với $n$ nào cũng có $x$ nằm ngoài ống.`
  }
}

function Lab({ block }: { block: VisualLabBlock }) {
  switch (block.lab) {
    case 'epsilon_delta':
      return <EpsilonDelta block={block} />
    case 'sequence_limit':
      return <SequenceLimit block={block} />
    case 'function_sequence':
      return <FunctionSequence block={block} />
  }
}

/** A model the learner can move, see docs/VISUAL_LAB_SPEC.md. It gives no score. */
export default function VisualLab({ block }: { block: VisualLabBlock }) {
  const [open, setOpen] = useState(false)
  return (
    <figure className="@container min-w-0 panel p-4">
      {block.title && (
        <h3 className="mb-3 font-semibold">
          <Markdown inline>{block.title}</Markdown>
        </h3>
      )}
      <Lab block={block} />
      {Boolean(block.tasks?.length) && (
        <div className="mt-4">
          <h4 className="text-sm font-semibold">Việc cần thử</h4>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
            {block.tasks!.map((task, i) => (
              <li key={i}>
                <Markdown inline>{task}</Markdown>
              </li>
            ))}
          </ol>
        </div>
      )}
      {!block.hide_conclusion && (
        <div className="mt-4">
          <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Ẩn kết luận' : 'Xem kết luận'}
          </Button>
          {open && (
            <div className="mt-2 text-sm">
              <Markdown>{conclusion(block)}</Markdown>
            </div>
          )}
        </div>
      )}
      {block.caption && <figcaption className="mt-3 text-sm text-muted">{block.caption}</figcaption>}
    </figure>
  )
}
