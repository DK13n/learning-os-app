import { CheckCircle2, Play, XCircle } from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { outputMatches } from '../../lib/grading/output'
import { percent, type AttemptResult } from '../../lib/grading/score'
import { useDraft } from '../../lib/study'
import type { CodeExerciseBlock } from '../../schemas'
import { htmlPage } from '../../services/runner/harness'
import { runCode, RunnerUnavailableError } from '../../services/runner/runCode'
import { Markdown } from '../Markdown'
import { Button, ErrorNote } from '../ui'
import { ExerciseFrame } from './ExerciseFrame'
import type { BlockProps } from './types'

const CodeEditor = lazy(() => import('../CodeEditor'))

interface TestOutcome {
  passed: boolean
  actual: string
  isError: boolean
  logs: string
}

/**
 * Learners run their code many times while working, so only the end of an exercise is recorded:
 * passing every test, or giving up by opening the solution (with the best score reached).
 */
export function CodeExercise({ block, onAttempt, previousScore }: BlockProps<CodeExerciseBlock>) {
  const { language, test_cases: tests, starter_code: starter } = block
  const [code, setCode] = useState(starter)
  const [running, setRunning] = useState(false)
  const [outcomes, setOutcomes] = useState<TestOutcome[]>()
  const [best, setBest] = useState(0)
  const [showSolution, setShowSolution] = useState(false)
  const [result, setResult] = useState<AttemptResult>()
  const [unavailable, setUnavailable] = useState(false)
  useDraft(block.block_id, code === starter ? '' : code)

  const finish = (next: AttemptResult) => {
    setResult(next)
    onAttempt?.(next)
  }
  const run = async () => {
    setRunning(true)
    setUnavailable(false)
    try {
      const raw = await runCode(language, code, tests.map((t) => t.input))
      const next = raw.map((r, i): TestOutcome =>
        'error' in r
          ? { passed: false, actual: r.error, isError: true, logs: r.logs }
          : {
              passed: outputMatches(tests[i]!.expected_output, r),
              actual: r.forms[0] ?? '',
              isError: false,
              logs: r.logs,
            },
      )
      setOutcomes(next)
      const scorePct = percent(next.filter((o) => o.passed).length, tests.length)
      setBest(Math.max(best, scorePct))
      if (scorePct === 100 && !result) finish({ scorePct, isCorrect: true })
    } catch (error) {
      if (!(error instanceof RunnerUnavailableError)) throw error
      setUnavailable(true)
    } finally {
      setRunning(false)
    }
  }
  const reveal = () => {
    setShowSolution(true)
    if (!result) finish({ scorePct: best, isCorrect: false, extra: { solution_viewed: true } })
  }

  const runButton = (
    <Button disabled={running} onClick={() => void run()}>
      <Play size={16} aria-hidden />
      {running ? (language === 'python' ? 'Đang chạy Python' : 'Đang chạy') : 'Chạy và chấm'}
    </Button>
  )
  return (
    <ExerciseFrame
      type="code_exercise"
      title={block.title}
      prompt={block.prompt}
      hints={block.hints}
      previousScore={previousScore}
      result={result}
      explanation={block.explanation}
      onRetry={() => {
        setCode(starter)
        setOutcomes(undefined)
        setBest(0)
        setShowSolution(false)
        setResult(undefined)
      }}
      actions={
        <>
          {tests.length > 0 && runButton}
          <Button variant="secondary" disabled={running} onClick={reveal}>
            Xem lời giải
          </Button>
        </>
      }
    >
      <Suspense fallback={<pre className="overflow-x-auto rounded-lg bg-page p-3 text-sm">{code}</pre>}>
        <CodeEditor code={code} language={language} label="Code của bạn" onChange={setCode} />
      </Suspense>
      {language === 'html_css' && (
        <iframe
          title="Xem trước trang"
          sandbox=""
          srcDoc={htmlPage(code)}
          className="h-64 w-full rounded-lg border border-line bg-white"
        />
      )}
      {language === 'python' && running && (
        <p className="text-sm text-muted">Lần đầu chạy Python cần tải khoảng 10 MB.</p>
      )}
      {unavailable && (
        <ErrorNote>
          Không tải được môi trường chạy code. Hãy kiểm tra mạng rồi thử lại. Lần này không tính điểm.
        </ErrorNote>
      )}
      {outcomes && (
        <ul aria-label="Kết quả kiểm tra" className="space-y-2">
          {tests.map((test, i) => {
            const outcome = outcomes[i]
            return outcome && <TestRow key={test.id} test={test} outcome={outcome} />
          })}
        </ul>
      )}
      {result && !showSolution && (
        <Button variant="secondary" onClick={() => setShowSolution(true)}>
          Xem lời giải mẫu
        </Button>
      )}
      {showSolution && (
        <div>
          <p className="mb-2 text-sm font-medium">Lời giải mẫu</p>
          <Suspense fallback={null}>
            <CodeEditor code={block.solution_code} language={language} label="Lời giải mẫu" />
          </Suspense>
        </div>
      )}
    </ExerciseFrame>
  )
}

function TestRow({
  test,
  outcome,
}: {
  test: CodeExerciseBlock['test_cases'][number]
  outcome: TestOutcome
}) {
  const Icon = outcome.passed ? CheckCircle2 : XCircle
  return (
    <li className="rounded-lg border border-line p-3 text-sm">
      <div className="flex items-start gap-2 font-medium">
        <Icon
          size={18}
          aria-label={outcome.passed ? 'Đạt' : 'Chưa đạt'}
          className={`mt-0.5 shrink-0 ${outcome.passed ? 'text-good-ink' : 'text-bad-ink'}`}
        />
        <span className="min-w-0">
          <Markdown inline>{test.description}</Markdown>
        </span>
      </div>
      {!outcome.passed && (
        <dl className="mt-2 space-y-1 pl-6">
          <Line label="Đầu vào" value={test.input} />
          <Line label="Cần ra" value={test.expected_output} />
          <Line label={outcome.isError ? 'Lỗi' : 'Kết quả của bạn'} value={outcome.actual || '(trống)'} />
        </dl>
      )}
      {outcome.logs && outcome.logs !== outcome.actual && (
        <pre className="mt-2 ml-6 overflow-x-auto rounded bg-soft p-2 text-xs">{outcome.logs}</pre>
      )}
    </li>
  )
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-muted">{label}</dt>
    <dd>
      <pre className="overflow-x-auto font-mono text-xs whitespace-pre-wrap">{value}</pre>
    </dd>
  </div>
)
