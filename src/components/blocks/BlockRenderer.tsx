import { Component, lazy, Suspense, type ReactNode } from 'react'
import { allBlockLabels } from '../../lib/messages'
import { playSound } from '../../lib/sound'
import type { Block } from '../../schemas'
import { ErrorNote } from '../ui'
import { AudioSpeech } from './AudioSpeech'
import { CodeExercise } from './CodeExercise'
import { CodeShowcase } from './CodeShowcase'
import { FillBlank } from './FillBlank'
import { FlashcardDeck } from './FlashcardDeck'
import { MarkdownMath } from './MarkdownMath'
import { Matching } from './Matching'
import { Mcq } from './Mcq'
import { Ordering } from './Ordering'
import { SpeakingPractice } from './SpeakingPractice'
import type { BlockProps } from './types'
import { VisualDiagram } from './VisualDiagram'

const MathGraph = lazy(() => import('./MathGraph'))
const VisualLab = lazy(() => import('./VisualLab'))

function renderBlock(props: BlockProps<Block>): ReactNode {
  const { block, ...rest } = props
  switch (block.block_type) {
    case 'markdown_math':
      return <MarkdownMath block={block} {...rest} />
    case 'visual_diagram':
      return <VisualDiagram block={block} {...rest} />
    case 'math_graph':
      return (
        <Suspense fallback={<p className="py-8 text-center text-sm text-muted">Đang tải đồ thị</p>}>
          <MathGraph block={block} />
        </Suspense>
      )
    case 'visual_lab':
      return (
        <Suspense fallback={<p className="py-8 text-center text-sm text-muted">Đang tải mô hình</p>}>
          <VisualLab block={block} />
        </Suspense>
      )
    case 'audio_speech':
      return <AudioSpeech block={block} {...rest} />
    case 'code_showcase':
      return <CodeShowcase block={block} {...rest} />
    case 'mcq':
      return <Mcq block={block} {...rest} />
    case 'fill_blank':
      return <FillBlank block={block} {...rest} />
    case 'matching':
      return <Matching block={block} {...rest} />
    case 'ordering':
      return <Ordering block={block} {...rest} />
    case 'flashcard_deck':
      return <FlashcardDeck block={block} {...rest} />
    case 'speaking_practice':
      return <SpeakingPractice block={block} {...rest} />
    case 'code_exercise':
      return <CodeExercise block={block} {...rest} />
  }
}

export function BlockRenderer(props: BlockProps<Block>) {
  const { block_id: id, block_type: type } = props.block
  const onAttempt: typeof props.onAttempt = (result) => {
    // Cards marked as forgotten are honest answers, not mistakes.
    playSound(result.isCorrect || type === 'flashcard_deck' ? 'correct' : 'wrong')
    props.onAttempt?.(result)
  }
  return (
    <div data-block-id={id}>
      <BlockBoundary name={allBlockLabels[type]}>{renderBlock({ ...props, onAttempt })}</BlockBoundary>
    </div>
  )
}

/** One block that fails must not take the rest of the lesson with it. */
class BlockBoundary extends Component<
  { name: string; children: ReactNode },
  { error?: unknown }
> {
  override state: { error?: unknown } = {}

  static getDerivedStateFromError(error: unknown) {
    return { error }
  }

  override render() {
    if (this.state.error === undefined) return this.props.children
    return (
      <ErrorNote>
        <p>Không hiển thị được phần {this.props.name}. Hãy kiểm tra mạng rồi tải lại trang.</p>
      </ErrorNote>
    )
  }
}
