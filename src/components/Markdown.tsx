import 'katex/dist/katex.min.css'
import type { ComponentProps, ReactNode } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { separateLists } from '../lib/markdownLists'

type Plugins = ComponentProps<typeof ReactMarkdown>['rehypePlugins']

const remarkPlugins = [remarkGfm, remarkMath]
const defaultRehype: Plugins = [rehypeKatex]

const link: Components['a'] = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
)
const blockComponents: Components = { a: link }
const inlineComponents: Components = { a: link, p: ({ children }): ReactNode => children }

/** GitHub Markdown with KaTeX. HTML in the source is shown as text, never rendered. */
export function Markdown({
  children,
  inline = false,
  extraRehype,
  components,
}: {
  children: string
  /** For labels and buttons: no paragraph around the text. */
  inline?: boolean
  extraRehype?: Plugins
  components?: Components
}) {
  const content = (
    <ReactMarkdown
      remarkPlugins={remarkPlugins}
      rehypePlugins={extraRehype ?? defaultRehype}
      components={components ?? (inline ? inlineComponents : blockComponents)}
    >
      {inline ? children : separateLists(children)}
    </ReactMarkdown>
  )
  return inline ? (
    <span className="md [&>*+*]:mt-0">{content}</span>
  ) : (
    <div className="md">{content}</div>
  )
}
