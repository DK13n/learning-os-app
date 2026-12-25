/**
 * Programs that run inside the sandbox. They are strings because they execute in a worker created
 * by a frame with an opaque origin: no access to the app's storage, cookies, DOM or token.
 */

const PYODIDE_URL = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/'

/** Evaluates the learner's code and one test input in a shared function scope. */
export const JS_WORKER = String.raw`
const show = (v) => {
  if (typeof v === 'string') return v
  try { const s = JSON.stringify(v); if (s !== undefined) return s } catch {}
  return String(v)
}
onmessage = async ({ data: { code, inputs } }) => {
  postMessage({ type: 'running' })
  const results = []
  for (const input of inputs) {
    const logs = []
    for (const level of ['log', 'info', 'warn', 'error']) {
      console[level] = (...args) => { logs.push(args.map(show).join(' ')) }
    }
    try {
      let value = new Function('__input', code + '\n;return eval(__input)')(input)
      value = await value
      const forms = value === undefined ? [logs.join('\n')] : [show(value), String(value)]
      if (typeof value === 'string') forms.push(JSON.stringify(value))
      let json
      try { json = JSON.stringify(value) } catch {}
      results.push({ forms, json, logs: logs.join('\n') })
    } catch (error) {
      results.push({ error: String(error), logs: logs.join('\n') })
    }
  }
  postMessage({ type: 'done', results })
}`

const PY_RUNNER = String.raw`
import ast, contextlib, io, json, re, sys, traceback

def _run(code, test_input):
    out = io.StringIO()
    scope = {"__name__": "__main__"}
    reads_stdin = re.search(r"\binput\s*\(|\bsys\.stdin\b", code) is not None
    value = None
    old_stdin = sys.stdin
    sys.stdin = io.StringIO(test_input if reads_stdin else "")
    try:
        with contextlib.redirect_stdout(out):
            exec(compile(code, "main.py", "exec"), scope)
            if test_input.strip() and not reads_stdin:
                tree = ast.parse(test_input.strip())
                last = tree.body.pop() if tree.body and isinstance(tree.body[-1], ast.Expr) else None
                exec(compile(tree, "test", "exec"), scope)
                if last is not None:
                    value = eval(compile(ast.Expression(last.value), "test", "eval"), scope)
    except BaseException as e:
        lines = traceback.format_exception_only(type(e), e)
        where = [f.lineno for f in traceback.extract_tb(e.__traceback__) if f.filename == "main.py"]
        message = "".join(lines).strip()
        if where:
            message += f" (dòng {where[-1]})"
        return json.dumps({"error": message, "logs": out.getvalue()})
    finally:
        sys.stdin = old_stdin
    if value is None:
        return json.dumps({"forms": [out.getvalue(), "None"] if not out.getvalue() else [out.getvalue()], "logs": out.getvalue()})
    result = {"forms": [str(value), repr(value)], "logs": out.getvalue()}
    try:
        result["json"] = json.dumps(value, allow_nan=False)
    except (TypeError, ValueError):
        pass
    return json.dumps(result)
`

/** Stays alive between runs because loading Python takes seconds. */
export const PY_WORKER = `
const ready = (async () => {
  const { loadPyodide } = await import(${JSON.stringify(PYODIDE_URL + 'pyodide.mjs')})
  const py = await loadPyodide({ indexURL: ${JSON.stringify(PYODIDE_URL)} })
  py.runPython(${JSON.stringify(PY_RUNNER)})
  return py
})()
ready.catch(() => undefined)
onmessage = async ({ data: { code, inputs } }) => {
  let py
  try {
    py = await ready
    await py.loadPackagesFromImports(code)
  } catch (error) {
    postMessage({ type: 'load_failed', message: String(error) })
    return
  }
  postMessage({ type: 'running' })
  const run = py.globals.get('_run')
  postMessage({ type: 'done', results: inputs.map((input) => JSON.parse(run(code, input))) })
}`

const cdn = 'https://cdn.jsdelivr.net'
const policies = {
  javascript: `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:`,
  python: `default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: ${cdn}; worker-src blob:; connect-src ${cdn}`,
}

/** A page whose only job is to start the worker and pass messages through. */
export function workerFrame(language: 'javascript' | 'python'): string {
  const source = language === 'python' ? PY_WORKER : JS_WORKER
  const literal = JSON.stringify(source).replace(/</g, '\\u003c')
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policies[language]}">
<script>
// Must stay a classic worker: module workers fail to start in a sandboxed (opaque origin) frame.
const worker = new Worker(URL.createObjectURL(new Blob([${literal}], { type: 'text/javascript' })))
worker.onmessage = (e) => parent.postMessage(e.data, '*')
worker.onerror = (e) => parent.postMessage({ type: 'load_failed', message: e.message || 'Worker error' }, '*')
onmessage = (e) => { if (e.source === parent) worker.postMessage(e.data) }
parent.postMessage({ type: 'ready' }, '*')
</script>`
}

/** Shows the learner's page. Its own scripts and every request except https images are blocked. */
export function htmlPage(code: string, script = '', nonce = ''): string {
  const scripts = nonce ? `; script-src 'nonce-${nonce}' 'unsafe-eval'` : ''
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data: https:${scripts}`
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"></head><body>${code}${script}</body></html>`
}

/** Grades HTML/CSS: every test input is a JavaScript expression evaluated in the page. */
export function htmlTestFrame(code: string, inputs: string[]): string {
  const nonce = crypto.randomUUID()
  const literal = JSON.stringify(inputs).replace(/</g, '\\u003c')
  const script = `<script nonce="${nonce}">
const results = ${literal}.map((input) => {
  try {
    const value = (0, eval)(input)
    return { forms: [String(value)], json: JSON.stringify(value), logs: '' }
  } catch (error) { return { error: String(error), logs: '' } }
})
parent.postMessage({ type: 'done', results }, '*')
</script>`
  return htmlPage(code, script, nonce)
}
