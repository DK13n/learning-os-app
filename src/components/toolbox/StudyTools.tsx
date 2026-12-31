import { NotebookPen } from 'lucide-react'
import { lazy, Suspense, useEffect } from 'react'
import { useMatch, useSearchParams } from 'react-router'
import { LESSON, blockOnScreen, getStudy, setActiveBlock, toLearner } from '../../lib/study'
import { useOpenTool, type Tool } from '../../lib/panels'
import { lastClassroomId, useClassroom } from '../../lib/useClassroom'
import { SelectionPopover } from './SelectionPopover'

const loadPanel = () => import('./ToolboxPanel')
const ToolboxPanel = lazy(loadPanel)
const tools: string[] = ['dictionary', 'translate', 'tutor', 'reference', 'notes'] satisfies Tool[]

/** Languages, subject and level of the open classroom, or of the last one. */
function useLearner() {
  const openId = useMatch('/classrooms/:id/*')?.params.id
  return toLearner(useClassroom(openId ?? lastClassroomId() ?? '')?.manifest)
}

/** Split pane beside the page on desktop, bottom sheet on phones. */
export function Toolbox() {
  const [params, setParams] = useSearchParams()
  const learner = useLearner()
  const tool = params.get('tool') ?? ''
  if (!tools.includes(tool)) return null
  const close = () =>
    setParams(
      (current) => {
        current.delete('tool')
        return current
      },
      { replace: true },
    )
  return (
    <>
      <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={close} aria-hidden />
      <aside
        aria-label="Công cụ học"
        onKeyDown={(e) => e.key === 'Escape' && close()}
        className="fixed inset-x-0 bottom-0 z-40 flex h-[80dvh] animate-sheet flex-col rounded-t-[22px] border-line bg-card pb-[env(safe-area-inset-bottom)] motion-reduce:animate-none md:static md:z-auto md:h-auto md:w-96 md:shrink-0 md:animate-none md:rounded-none md:border-l xl:w-[27rem]"
      >
        <Suspense fallback={<p className="p-5 text-muted">Đang tải.</p>}>
          <ToolboxPanel tool={tool as Tool} learner={learner} onClose={close} />
        </Suspense>
      </aside>
    </>
  )
}

/** Sits in the corner of the reading area. */
export function ToolboxButton() {
  const [params] = useSearchParams()
  const openTool = useOpenTool()
  const learner = useLearner()
  const isOpen = tools.includes(params.get('tool') ?? '')

  useEffect(() => {
    // Fetched early so the first tap opens at once.
    const timer = setTimeout(() => void loadPanel().catch(() => undefined), 3000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <>
      <SelectionPopover learner={learner} />
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            const study = getStudy()
            setActiveBlock((study && blockOnScreen(study)) ?? LESSON)
            openTool(study ? 'tutor' : 'dictionary')
          }}
          className="btn btn-primary absolute right-4 bottom-4 z-20 inline-flex size-14 items-center justify-center gap-2 rounded-2xl bg-accent text-sm font-medium text-on-accent hover:brightness-110 md:w-auto md:px-5"
        >
          <NotebookPen size={22} aria-hidden />
          <span className="max-md:sr-only">Công cụ học</span>
        </button>
      )}
    </>
  )
}
