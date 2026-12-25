import initSqlJs, { type SqlValue } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url'
import type { RawResult } from './runCode'

/**
 * A test input that starts with SELECT or WITH is a check query run after the learner's code.
 * Anything else is setup (CREATE, INSERT, ...) run before it, and the learner's last result counts.
 */
const isQuery = (sql: string) => /^\s*(?:select|with)\b/i.test(sql)

const ready = initSqlJs({ locateFile: () => wasmUrl })

self.onmessage = async (event: MessageEvent<{ code: string; inputs: string[] }>) => {
  const { code, inputs } = event.data
  let SQL
  try {
    SQL = await ready
  } catch (error) {
    self.postMessage({ type: 'load_failed', message: String(error) })
    return
  }
  self.postMessage({ type: 'running' })
  const results = inputs.map((input): RawResult => {
    const db = new SQL.Database()
    try {
      const steps = isQuery(input) ? [code, input] : [input, code]
      const last = steps.map((sql) => db.exec(sql).at(-1)).at(-1)
      if (!last) return { forms: [''], json: '[]', logs: '' }
      const { columns, values } = last
      const text = (row: SqlValue[]) => row.map((cell) => String(cell ?? 'NULL')).join('|')
      const rows = values.map(text)
      return {
        forms: [
          rows.join('\n'),
          [columns.join('|'), ...rows].join('\n'),
          JSON.stringify(values.map((row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])))),
        ],
        json: JSON.stringify(values),
        logs: '',
      }
    } catch (error) {
      return { error: String(error), logs: '' }
    } finally {
      db.close()
    }
  })
  self.postMessage({ type: 'done', results })
}
