import { CheckCircle2, Circle, CircleDashed, Zap } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { ClassroomHeader, NoContent, useOpenClassroom } from '../components/ClassroomHeader'
import { Markdown } from '../components/Markdown'
import { Badge, Button } from '../components/ui'
import { PASS_PCT } from '../lib/grading/score'
import { blockTypeLabels, tagLabel, timeAgo } from '../lib/messages'
import {
  exerciseTitle,
  filterItems,
  pickSprint,
  practiceGroups,
  sessionPath,
  showOptions,
  SPRINT_SIZE,
  type PracticeGroup,
  type PracticeItem,
} from '../lib/practice'
import type { ClassroomView } from '../lib/useClassroom'

const PAGE_SIZE = 30

export function PracticePage() {
  const { id = '' } = useParams()
  const view = useOpenClassroom(id)
  if (view === undefined) return null
  if (view === null) return <Navigate replace to="/" />
  return (
    <>
      <ClassroomHeader view={view} title="Luyện tập" />
      {view.registry ? <Bank view={view} /> : <NoContent id={id} />}
    </>
  )
}

function Bank({ view }: { view: ClassroomView }) {
  const { id } = view.classroom
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const groups = practiceGroups(view.manifest, view.registry, view.banks, view.progress)
  const group = groups.find((g) => g.slug === params.get('group'))
  const inGroup = group ? group.items : groups.flatMap((g) => g.items)

  // Values that no exercise has any more, such as after a sync, still show so they can be undone.
  const filter = {
    type: params.get('type') ?? '',
    level: params.get('level') ?? '',
    show: params.get('show') ?? '',
    concept: params.get('concept') ?? '',
  }
  const items = filterItems(inGroup, { ...filter, level: Number(filter.level) })
  const set = (changes: Record<string, string>) =>
    setParams(
      (current) => {
        for (const [key, value] of Object.entries(changes)) {
          if (value) current.set(key, value)
          else current.delete(key)
        }
        return current
      },
      { replace: true },
    )
  const values = <T extends string | number>(of: (p: PracticeItem) => T[], selected: string) =>
    [...new Set([...inGroup.flatMap(of).map(String), ...(selected ? [selected] : [])])].sort(
      (a, b) => a.localeCompare(b, 'vi', { numeric: true }),
    )
  const types = values((p) => [p.item.block.block_type], filter.type)
  const levels = values((p) => [p.item.difficulty_level], filter.level)
  const concepts = values((p) => p.item.concept_tags, filter.concept)

  if (!groups.length) {
    return <p className="mt-8 text-muted">Lớp học chưa có kho bài tập nào.</p>
  }
  return (
    <>
      <div
        role="group"
        aria-label="Chọn nhóm bài"
        className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 py-1"
      >
        {[undefined, ...groups].map((g) => (
          <button
            key={g?.slug ?? ''}
            type="button"
            aria-pressed={g === group}
            onClick={() => set({ group: g?.slug ?? '', type: '', level: '' })}
            className="min-h-11 shrink-0 rounded-lg border border-line bg-card px-4 text-sm font-medium aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white"
          >
            {g?.title ?? 'Tất cả'}
          </button>
        ))}
      </div>
      {group && <GroupIntro group={group} />}

      {inGroup.length > 0 && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Select
              label="Trạng thái"
              value={filter.show}
              onChange={(show) => set({ show })}
              options={Object.entries(showOptions)}
            />
            <Select
              label="Dạng bài"
              value={filter.type}
              onChange={(type) => set({ type })}
              options={types.map((t) => [t, blockTypeLabels[t as keyof typeof blockTypeLabels] ?? t])}
            />
            <Select
              label="Độ khó"
              value={filter.level}
              onChange={(level) => set({ level })}
              options={levels.map((l) => [l, `${l}/10`])}
            />
            <Select
              label="Chủ đề"
              value={filter.concept}
              onChange={(concept) => set({ concept })}
              options={concepts.map((c) => [c, tagLabel(c)])}
            />
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-muted">
              {items.length} bài, đã đạt {items.filter((p) => (p.score ?? 0) >= PASS_PCT).length}
            </p>
            {items.length > 0 && (
              <Button onClick={() => void navigate(sessionPath(id, pickSprint(items)))}>
                <Zap size={16} aria-hidden />
                Luyện nhanh {Math.min(SPRINT_SIZE, items.length)} câu
              </Button>
            )}
          </div>
          {items.length > 0 ? (
            <ItemList key={params.toString()} items={items} classroomId={id} />
          ) : (
            <div className="mt-4 space-y-3">
              <p>Không có bài nào khớp bộ lọc.</p>
              <Button
                variant="secondary"
                onClick={() => set({ type: '', level: '', show: '', concept: '' })}
              >
                Bỏ bộ lọc
              </Button>
            </div>
          )}
        </>
      )}
      {!inGroup.length && !group && (
        <p className="mt-6 text-muted">Chưa có bài tập nào trên máy này.</p>
      )}
    </>
  )
}

function GroupIntro({ group }: { group: PracticeGroup }) {
  return (
    <div className="mt-4 space-y-2 text-sm text-muted">
      {group.description && <p>{group.description}</p>}
      {group.isMissing && <p>Chưa tải được nhóm bài này. Hãy thử làm mới lớp học.</p>}
      {!group.isMissing && !group.items.length && <p>Nhóm này chưa có bài tập nào.</p>}
    </div>
  )
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: [value: string, label: string][]
}) {
  return (
    <label className="min-w-0 text-sm">
      <span className="text-muted">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`mt-1 block min-h-11 w-full rounded-lg border bg-card px-3 text-base text-ink md:text-sm ${value ? 'border-accent' : 'border-line'}`}
      >
        <option value="">Tất cả</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

function ItemList({ items, classroomId }: { items: PracticeItem[]; classroomId: string }) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  return (
    <>
      <ul className="mt-4 space-y-3">
        {items.slice(0, limit).map((p) => (
          <ItemCard
            key={`${p.group}/${p.item.exercise_id}`}
            practice={p}
            href={sessionPath(classroomId, [p.item.exercise_id])}
          />
        ))}
      </ul>
      {items.length > limit && (
        <Button
          variant="secondary"
          className="mt-4 w-full"
          onClick={() => setLimit(limit + PAGE_SIZE)}
        >
          Xem thêm {Math.min(PAGE_SIZE, items.length - limit)} bài
        </Button>
      )}
    </>
  )
}

function ItemCard({ practice, href }: { practice: PracticeItem; href: string }) {
  const { item, score, lastTried, isWeak } = practice
  const passed = score !== undefined && score >= PASS_PCT
  const Icon = passed ? CheckCircle2 : score === undefined ? Circle : CircleDashed
  const label = blockTypeLabels[item.block.block_type]
  return (
    <li className="relative flex gap-3 rounded-2xl border border-line bg-card p-4 hover:border-accent">
      <Icon
        size={22}
        aria-hidden
        className={`mt-0.5 shrink-0 ${passed ? 'text-good-ink' : 'text-muted'}`}
      />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="line-clamp-3 font-medium break-words">
          <Markdown inline>{exerciseTitle(item.block) ?? label}</Markdown>
        </div>
        <p className="text-sm text-muted">
          {label}, độ khó {item.difficulty_level}/10, tuần {item.week_number}
          {score !== undefined && lastTried && `. Lần trước ${score}%, ${timeAgo(lastTried)}`}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {isWeak && <Badge tone="warn">Cần ôn</Badge>}
          {item.concept_tags.map((tag) => (
            <Badge key={tag}>{tagLabel(tag)}</Badge>
          ))}
        </div>
      </div>
      {/* The title may hold links of its own, so the card link sits beside it. */}
      <Link
        to={href}
        className="self-center text-sm font-medium text-accent-ink after:absolute after:inset-0 after:rounded-2xl"
      >
        {score === undefined ? 'Làm bài' : 'Làm lại'}
      </Link>
    </li>
  )
}
