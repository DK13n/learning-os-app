import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import codingLabs from '../../../fixtures/demo_math_code/coding_labs_bank.json'
import mathLesson from '../../../fixtures/demo_math_code/W01_S01_lesson.json'
import { outputMatches, type ActualOutput } from '../../lib/grading/output'
import { codeExerciseBlockSchema } from '../../schemas'
import { htmlTestFrame, JS_WORKER, workerFrame } from './harness'

type Result = ActualOutput & { logs: string; error?: string }

/** Runs the worker program with stand-ins for the worker's globals. */
async function runJs(code: string, inputs: string[]): Promise<Result[]> {
  let results: Result[] = []
  const scope: Record<string, unknown> = {
    console: {},
    postMessage: (m: { type: string; results: Result[] }) => {
      if (m.type === 'done') results = m.results
    },
  }
  runInNewContext(JS_WORKER, scope)
  await (scope.onmessage as (e: unknown) => Promise<void>)({ data: { code, inputs } })
  return results
}

describe('JavaScript runner', () => {
  const exercises = [...mathLesson.inline_exercises, ...codingLabs.items.map((i) => i.block)]
    .filter((b) => b.block_type === 'code_exercise')
    .map((b) => codeExerciseBlockSchema.parse(b))

  it.each(exercises)('grades $block_id: solution passes, starter fails', async (block) => {
    const inputs = block.test_cases.map((t) => t.input)
    const verdicts = async (code: string) =>
      (await runJs(code, inputs)).map(
        (r, i) => !r.error && outputMatches(block.test_cases[i]!.expected_output, r),
      )
    expect(await verdicts(block.solution_code)).toEqual(inputs.map(() => true))
    expect(await verdicts(block.starter_code)).toEqual(inputs.map(() => false))
  })

  it('supports const functions, statements, promises and printed output', async () => {
    const code = 'const double = (n) => n * 2; let count = 0'
    const results = await runJs(code, [
      'double(2)',
      'const y = 5; double(y)',
      'Promise.resolve(++count)',
      'console.log(double(1), [1])',
      '++count',
    ])
    expect(results.map((r) => r.forms[0])).toEqual(['4', '10', '1', '2 [1]', '1'])
  })

  it('reports errors per test', async () => {
    const [syntax] = await runJs('function (', ['1'])
    expect(syntax!.error).toContain('SyntaxError')
    const [bad, good] = await runJs('', ['missing()', '1'])
    expect(bad!.error).toContain('ReferenceError')
    expect(good!.forms[0]).toBe('1')
  })
})

describe('sandbox pages', () => {
  it('cannot be closed early by code containing a script tag', () => {
    const page = htmlTestFrame('<p>hi</p>', ['"</script><script>alert(1)</script>"'])
    expect(page.match(/<\/script>/g)).toHaveLength(1)
    expect(workerFrame('python').match(/<\/script>/g)).toHaveLength(1)
  })
  it('gives JavaScript no network access', () => {
    expect(workerFrame('javascript')).toContain("default-src 'none'")
    expect(workerFrame('javascript')).not.toContain('connect-src')
  })
})
