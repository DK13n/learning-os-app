import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { sql } from '@codemirror/lang-sql'
import { indentWithTab } from '@codemirror/commands'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorState, type Extension } from '@codemirror/state'
import { Decoration, EditorView, keymap, lineNumbers } from '@codemirror/view'
import { classHighlighter } from '@lezer/highlight'
import { minimalSetup } from 'codemirror'
import { useEffect, useEffectEvent, useRef } from 'react'

/** Heavy: load through React.lazy. */

function languageOf(name: string): Extension {
  switch (name.toLowerCase()) {
    case 'javascript':
    case 'js':
    case 'jsx':
    case 'json':
      return javascript({ jsx: true })
    case 'typescript':
    case 'ts':
    case 'tsx':
      return javascript({ jsx: true, typescript: true })
    case 'python':
    case 'py':
      return python()
    case 'sql':
      return sql()
    case 'html':
    case 'html_css':
      return html()
    case 'css':
      return css()
    default:
      return []
  }
}

const theme = EditorView.theme({
  '&': { backgroundColor: 'var(--color-page)', color: 'var(--color-ink)', fontSize: '16px' },
  '&.cm-focused': { outline: '2px solid var(--color-accent)', outlineOffset: '1px' },
  '@media (min-width: 768px)': { '&': { fontSize: '14px' } },
  '.cm-content': { caretColor: 'var(--color-ink)', padding: '0.75rem 0' },
  '.cm-cursor': { borderLeftColor: 'var(--color-ink)' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'var(--color-muted)',
    border: 'none',
  },
  '.cm-scroller': { fontFamily: 'ui-monospace, Consolas, monospace', lineHeight: '1.6' },
  '.cm-marked': { backgroundColor: 'var(--color-accent-soft)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
    backgroundColor: 'var(--color-accent-soft) !important',
  },
})

export default function CodeEditor({
  code,
  language,
  label,
  onChange,
  markedLine,
}: {
  /** Initial text; later changes replace the document. */
  code: string
  language: string
  label: string
  /** Omit for read-only code. */
  onChange?: (code: string) => void
  markedLine?: number
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const editable = onChange !== undefined
  const changed = useEffectEvent((text: string) => onChange?.(text))
  const initialCode = useEffectEvent(() => code)

  useEffect(() => {
    const mark = Decoration.line({ class: 'cm-marked' })
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initialCode(),
        extensions: [
          editable ? [minimalSetup, keymap.of([indentWithTab])] : [],
          lineNumbers(),
          languageOf(language),
          syntaxHighlighting(classHighlighter),
          theme,
          EditorState.readOnly.of(!editable),
          EditorView.editable.of(editable),
          EditorView.contentAttributes.of({ 'aria-label': label }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) changed(update.state.doc.toString())
          }),
          markedLine && markedLine >= 1
            ? EditorView.decorations.of((v) =>
                markedLine <= v.state.doc.lines
                  ? Decoration.set(mark.range(v.state.doc.line(markedLine).from))
                  : Decoration.none,
              )
            : [],
        ],
      }),
    })
    view.current = editor
    return () => editor.destroy()
  }, [language, label, editable, markedLine])

  useEffect(() => {
    const editor = view.current
    if (!editor || editor.state.doc.toString() === code) return
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: code } })
  }, [code])

  return <div ref={host} className="code-view overflow-hidden rounded-lg border border-line" />
}
