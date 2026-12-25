import { useState, type KeyboardEvent } from 'react'
import { scoreDeck, type AttemptResult, type SelfRating } from '../../lib/grading/score'
import type { FlashcardDeckBlock } from '../../schemas'
import { Markdown } from '../Markdown'
import { SpeakButton } from '../SpeakButton'
import { Button } from '../ui'
import { ExerciseFrame } from './ExerciseFrame'
import type { BlockProps } from './types'

const ratings: { value: SelfRating; label: string }[] = [
  { value: 'again', label: 'Quên' },
  { value: 'hard', label: 'Khó' },
  { value: 'good', label: 'Nhớ' },
  { value: 'easy', label: 'Dễ' },
]

export function FlashcardDeck({
  block,
  classroomContext,
  onAttempt,
  previousScore,
}: BlockProps<FlashcardDeckBlock>) {
  const { cards } = block
  const allIds = cards.map((c) => c.id)
  const [queue, setQueue] = useState(allIds)
  const [flipped, setFlipped] = useState(false)
  /** First rating of each card; repeats of forgotten cards are practice only. */
  const [given, setGiven] = useState<Record<string, SelfRating>>({})
  const [result, setResult] = useState<AttemptResult>()
  const card = cards.find((c) => c.id === queue[0])

  const rate = (rating: SelfRating) => {
    if (!card || !flipped) return
    const next = { ...given, [card.id]: given[card.id] ?? rating }
    const rest = queue.slice(1)
    if (rating === 'again') rest.push(card.id)
    setGiven(next)
    setQueue(rest)
    setFlipped(false)
    if (rest.length) return
    const finished = scoreDeck(next)
    setResult(finished)
    onAttempt?.(finished)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const rating = ratings[Number(event.key) - 1]
    if (rating && flipped) {
      event.preventDefault()
      rate(rating.value)
    }
  }

  return (
    <ExerciseFrame
      type="flashcard_deck"
      title={block.title}
      previousScore={previousScore}
      result={result}
      onRetry={() => {
        setQueue(allIds)
        setGiven({})
        setResult(undefined)
      }}
    >
      {card ? (
        <div onKeyDown={onKeyDown} className="space-y-3">
          <p className="text-sm text-muted">Còn {queue.length} thẻ</p>
          <div className="relative [perspective:1000px]">
            <button
              key={`${card.id}-${queue.length}`}
              type="button"
              autoFocus={Object.keys(given).length > 0}
              onClick={() => setFlipped(!flipped)}
              aria-label={flipped ? `Mặt sau: ${card.back}` : `Mặt trước: ${card.front}. Bấm để lật`}
              className={`flip-card grid min-h-56 w-full rounded-2xl ${flipped ? 'is-flipped' : ''}`}
            >
              <span className="col-start-1 row-start-1 flex flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-page px-6 py-12 text-center">
                <span className="text-xl font-semibold">
                  <Markdown inline>{card.front}</Markdown>
                </span>
                {card.front_sub && <span className="text-muted">{card.front_sub}</span>}
              </span>
              <span className="col-start-1 row-start-1 flex [transform:rotateY(180deg)] flex-col items-center justify-center gap-3 rounded-2xl border border-accent bg-accent-soft px-6 py-12 text-center">
                <span className="text-lg">
                  <Markdown inline>{card.back}</Markdown>
                </span>
                {card.example && (
                  <span className="text-sm italic">
                    <Markdown inline>{card.example}</Markdown>
                  </span>
                )}
              </span>
            </button>
            <div className="absolute top-1 right-1">
              <SpeakButton
                key={card.id}
                text={flipped && card.example ? card.example : card.front}
                lang={card.tts_lang ?? classroomContext.targetLang}
              />
            </div>
          </div>
          {flipped ? (
            <div role="group" aria-label="Bạn nhớ thẻ này thế nào?" className="grid grid-cols-4 gap-2">
              {ratings.map(({ value, label }, i) => (
                <Button key={value} variant="secondary" className="px-1!" onClick={() => rate(value)}>
                  {label}
                  <kbd aria-hidden className="hidden font-sans text-xs text-muted md:inline">
                    {i + 1}
                  </kbd>
                </Button>
              ))}
            </div>
          ) : (
            <p className="text-center text-sm text-muted">Bấm vào thẻ để lật</p>
          )}
        </div>
      ) : (
        <p className="text-sm">Bạn đã ôn hết {cards.length} thẻ.</p>
      )}
    </ExerciseFrame>
  )
}
