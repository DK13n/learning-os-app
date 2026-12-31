import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { errorMessage } from '../../lib/messages'
import { useOpenTool } from '../../lib/panels'
import type { Learner } from '../../lib/study'
import { lookUp, type DictionaryResult } from '../../services/tools/dictionary'
import { SpeakButton } from '../SpeakButton'
import { Button, ErrorNote } from '../ui'
import { SaveWordButton } from './SaveWordButton'
import { dictionaryWord, translateInput } from './state'

export function DictionaryTool({ learner }: { learner: Learner }) {
  const word = dictionaryWord.use()
  return (
    <div className="space-y-4 p-4">
      <SearchForm key={word} word={word} />
      {word ? (
        <Entry key={word} word={word} learner={learner} />
      ) : (
        <p className="text-sm text-muted">
          Từ điển Anh - Anh. Từ đã tra được lưu trên máy để xem lại khi mất mạng.
        </p>
      )}
    </div>
  )
}

function SearchForm({ word }: { word: string }) {
  const [text, setText] = useState(word)
  return (
    <form
      role="search"
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        dictionaryWord.set(text.trim())
      }}
    >
      <input
        type="search"
        lang="en"
        aria-label="Từ tiếng Anh cần tra"
        placeholder="Nhập từ tiếng Anh"
        autoCapitalize="none"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="min-h-11 min-w-0 flex-1 field bg-page px-3 text-base placeholder:text-muted"
      />
      <Button type="submit" aria-label="Tra từ" disabled={!text.trim()}>
        <Search size={18} aria-hidden />
      </Button>
    </form>
  )
}

function Entry({ word, learner }: { word: string; learner: Learner }) {
  const openTool = useOpenTool()
  const [result, setResult] = useState<DictionaryResult>()
  const [error, setError] = useState<unknown>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    lookUp(word).then(
      (found) => current && setResult(found),
      (e: unknown) => current && setError(e),
    )
    return () => {
      current = false
    }
  }, [word, attempt])

  const translateButton = (
    <Button
      variant="secondary"
      onClick={() => {
        translateInput.set({
          text: word,
          from: 'en',
          to: learner.instructionLang.startsWith('en') ? 'vi' : learner.instructionLang,
        })
        openTool('translate')
      }}
    >
      Dịch từ này
    </Button>
  )
  if (error !== undefined) {
    return (
      <div className="space-y-3">
        <ErrorNote>{errorMessage(error)}</ErrorNote>
        <div className="flex gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setError(undefined)
              setAttempt(attempt + 1)
            }}
          >
            Thử lại
          </Button>
          {translateButton}
        </div>
      </div>
    )
  }
  if (!result) return <p className="text-muted">Đang tra.</p>
  return (
    <article className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 lang="en" className="text-xl font-bold break-words">
            {result.word}
          </h2>
          {result.ipa && <p className="text-muted">{result.ipa}</p>}
        </div>
        <SpeakButton text={result.word} lang="en-US" audioUrl={result.audioUrl} />
      </div>
      <div className="flex flex-wrap gap-2">
        {translateButton}
        <SaveWordButton
          text={result.word}
          meaning={result.meanings[0]?.definitions[0]?.definition ?? ''}
        />
      </div>
      {result.meanings.map((meaning, i) => (
        <section key={i} lang="en">
          <h3 className="text-sm font-semibold text-accent-ink">{meaning.partOfSpeech}</h3>
          <ol className="mt-1 list-decimal space-y-2 pl-5 text-sm">
            {meaning.definitions.slice(0, 5).map(({ definition, example }, j) => (
              <li key={j}>
                {definition}
                {example && <p className="text-muted">“{example}”</p>}
              </li>
            ))}
          </ol>
          {meaning.synonyms.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-x-1 text-sm">
              <span lang="vi" className="text-muted">
                Đồng nghĩa:
              </span>
              {meaning.synonyms.slice(0, 6).map((synonym) => (
                <button
                  key={synonym}
                  type="button"
                  onClick={() => dictionaryWord.set(synonym)}
                  className="min-h-11 rounded-lg px-2 text-accent-ink hover:bg-soft"
                >
                  {synonym}
                </button>
              ))}
            </div>
          )}
        </section>
      ))}
    </article>
  )
}
