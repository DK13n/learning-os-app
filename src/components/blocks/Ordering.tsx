import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { scoreOrder, shuffled, type AttemptResult } from '../../lib/grading/score'
import { useDraft } from '../../lib/study'
import type { OrderingBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { Button, iconButtonClass } from '../ui'
import { ExerciseFrame } from './ExerciseFrame'
import type { BlockProps } from './types'

export function Ordering({ block, onAttempt, previousScore }: BlockProps<OrderingBlock>) {
  const { items, correct_order: correct } = block
  const ids = items.map((item) => item.id)
  const [order, setOrder] = useState(() => shuffled(ids, correct))
  const [result, setResult] = useState<AttemptResult>()
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const content = (id: string) => items.find((item) => item.id === id)?.content ?? id
  useDraft(block.block_id, order.map((id, i) => `${i + 1}. ${content(id)}`).join('\n'))

  const move = (from: number, to: number) => {
    if (to >= 0 && to < order.length) setOrder(arrayMove(order, from, to))
  }
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over) move(order.indexOf(String(active.id)), order.indexOf(String(over.id)))
  }
  const check = () => {
    // Repeated words are interchangeable, so contents are compared rather than IDs.
    const next = scoreOrder(correct.map(content), order.map(content))
    setResult(next)
    onAttempt?.(next)
  }

  return (
    <ExerciseFrame
      type="ordering"
      title={block.title}
      prompt={block.instruction}
      hints={block.hint ? [block.hint] : []}
      previousScore={previousScore}
      result={result}
      explanation={block.explanation}
      onRetry={() => {
        setOrder(shuffled(ids, correct))
        setResult(undefined)
      }}
      actions={<Button onClick={check}>Kiểm tra</Button>}
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={order} strategy={verticalListSortingStrategy} disabled={Boolean(result)}>
          <ol className="space-y-2">
            {order.map((id, i) => (
              <Row
                key={id}
                id={id}
                index={i}
                last={i === order.length - 1}
                verdict={result && content(id) === content(correct[i] ?? '')}
                onMove={(step) => move(i, i + step)}
              >
                <Markdown inline>{content(id)}</Markdown>
              </Row>
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {result && !result.isCorrect && (
        <div className="text-sm">
          <p className="font-medium">Thứ tự đúng:</p>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            {correct.map((id) => (
              <li key={id}>
                <Markdown inline>{content(id)}</Markdown>
              </li>
            ))}
          </ol>
        </div>
      )}
    </ExerciseFrame>
  )
}

function Row({
  id,
  index,
  last,
  verdict,
  onMove,
  children,
}: {
  id: string
  index: number
  last: boolean
  /** Undefined until checked. */
  verdict?: boolean
  onMove: (step: number) => void
  children: ReactNode
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  const look =
    verdict === undefined
      ? 'border-line bg-card'
      : verdict
        ? 'border-good-ink bg-good-soft'
        : 'border-bad-ink bg-bad-soft'
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center rounded-lg border ${look} ${isDragging ? 'relative z-10 shadow-lg' : ''}`}
    >
      {verdict === undefined && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          aria-label={`Kéo mục ${index + 1}`}
          className={`touch-none cursor-grab ${iconButtonClass}`}
        >
          <GripVertical size={18} aria-hidden />
        </button>
      )}
      <span className="min-w-0 flex-1 px-2 py-2 text-sm break-words">{children}</span>
      {verdict === undefined && (
        <>
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            aria-label={`Đưa mục ${index + 1} lên`}
            className={`disabled:opacity-30 ${iconButtonClass}`}
          >
            <ArrowUp size={18} aria-hidden />
          </button>
          <button
            type="button"
            disabled={last}
            onClick={() => onMove(1)}
            aria-label={`Đưa mục ${index + 1} xuống`}
            className={`disabled:opacity-30 ${iconButtonClass}`}
          >
            <ArrowDown size={18} aria-hidden />
          </button>
        </>
      )}
    </li>
  )
}
