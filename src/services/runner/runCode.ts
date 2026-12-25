import type { CodeExerciseBlock } from '../../schemas'
import type { ActualOutput } from '../../lib/grading/output'
import { htmlTestFrame, workerFrame } from './harness'

type Language = CodeExerciseBlock['language']

export type RawResult = (ActualOutput & { logs: string }) | { error: string; logs: string }

type Message =
  | { type: 'ready' }
  | { type: 'running' }
  | { type: 'load_failed'; message: string }
  | { type: 'done'; results: RawResult[] }

/** The runtime itself could not start; the learner's code was not judged. */
export class RunnerUnavailableError extends Error {
  override name = 'RunnerUnavailableError'
}

const RUN_LIMIT_MS: Record<Language, number> = {
  javascript: 3000,
  html_css: 3000,
  sql: 5000,
  python: 10_000,
}
const LOAD_LIMIT_MS = 90_000

interface Runtime {
  send(message: unknown): void
  listen(handler: (message: Message) => void): void
  dispose(): void
}

function frameRuntime(srcdoc: string): Runtime {
  const frame = document.createElement('iframe')
  // Without allow-same-origin the frame gets an opaque origin, cut off from the app's data.
  frame.setAttribute('sandbox', 'allow-scripts')
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  // Kept in layout so getComputedStyle and element sizes work in HTML tests.
  frame.style.cssText =
    'position:fixed;left:-10000px;top:0;width:1024px;height:768px;border:0;visibility:hidden'
  frame.srcdoc = srcdoc
  let handler: (message: Message) => void = () => undefined
  let isReady = false
  const waiting: unknown[] = []
  const onMessage = (event: MessageEvent<Message>) => {
    if (event.source !== frame.contentWindow) return
    if (event.data.type === 'ready') {
      isReady = true
      waiting.splice(0).forEach((message) => frame.contentWindow!.postMessage(message, '*'))
    } else handler(event.data)
  }
  window.addEventListener('message', onMessage)
  document.body.append(frame)
  return {
    send: (message) => {
      if (isReady) frame.contentWindow!.postMessage(message, '*')
      else waiting.push(message)
    },
    listen: (next) => (handler = next),
    dispose: () => {
      window.removeEventListener('message', onMessage)
      frame.remove()
    },
  }
}

function sqlRuntime(): Runtime {
  const worker = new Worker(new URL('./sqlWorker.ts', import.meta.url), { type: 'module' })
  return {
    send: (message) => worker.postMessage(message),
    listen: (handler) => {
      worker.onmessage = (event: MessageEvent<Message>) => handler(event.data)
      worker.onerror = (event) => handler({ type: 'load_failed', message: event.message })
    },
    dispose: () => worker.terminate(),
  }
}

/** Python is reused between runs; everything else starts fresh. */
let python: Runtime | undefined
let pythonQueue: Promise<unknown> = Promise.resolve()

const timeoutResult = (language: Language): RawResult => ({
  error: `Chạy quá ${RUN_LIMIT_MS[language] / 1000} giây nên đã bị dừng. Có thể code đang lặp vô hạn.`,
  logs: '',
})

/** Runs the code once per test input and returns one result for each. */
export function runCode(language: Language, code: string, inputs: string[]): Promise<RawResult[]> {
  if (language !== 'python') return execute(language, code, inputs)
  const run = pythonQueue.then(() => execute(language, code, inputs))
  pythonQueue = run.catch(() => undefined)
  return run
}

function execute(language: Language, code: string, inputs: string[]): Promise<RawResult[]> {
  let runtime: Runtime
  if (language === 'python') runtime = python ??= frameRuntime(workerFrame('python'))
  else if (language === 'javascript') runtime = frameRuntime(workerFrame('javascript'))
  else if (language === 'sql') runtime = sqlRuntime()
  else runtime = frameRuntime(htmlTestFrame(code, inputs))

  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout>
    const finish = (keepAlive: boolean, settle: () => void) => {
      clearTimeout(timer)
      if (!keepAlive) {
        runtime.dispose()
        if (language === 'python') python = undefined
      }
      settle()
    }
    const startRunLimit = () => {
      clearTimeout(timer)
      timer = setTimeout(
        () => finish(false, () => resolve(inputs.map(() => timeoutResult(language)))),
        RUN_LIMIT_MS[language],
      )
    }
    const unavailable = (message: string) =>
      finish(false, () => reject(new RunnerUnavailableError(message)))

    runtime.listen((message) => {
      if (message.type === 'running') startRunLimit()
      else if (message.type === 'load_failed') unavailable(message.message)
      else if (message.type === 'done') {
        finish(language === 'python', () => resolve(message.results))
      }
    })
    if (language === 'html_css') startRunLimit()
    else {
      timer = setTimeout(() => unavailable('Timed out while loading'), LOAD_LIMIT_MS)
      runtime.send({ code, inputs })
    }
  })
}
