import {
  ArrowLeft,
  ChevronRight,
  CheckCircle2,
  Circle,
  CircleDashed,
  ListFilter,
  Play,
  Shuffle,
  Zap,
} from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { CoverArt, Tile } from '../components/Art'
import { ClassroomHeader, NoContent, useOpenClassroom } from '../components/ClassroomHeader'
import { Markdown } from '../components/Markdown'
import { InfoTip } from '../components/Popover'
import { Badge, Button, buttonClass } from '../components/ui'
import { PASS_PCT } from '../lib/grading/score'
import { blockTypeLabels, tagLabel, timeAgo } from '../lib/messages'
import {
  exerciseTitle,
  filterItems,
  needsReview,
  pickRandom,
  pickSprint,
  practiceGroups,
  practiceSets,
  randomChoice,
  remaining,
  sessionPath,
  SET_SIZE,
  showOptions,
  SPRINT_SIZE,
  weeksOf,
  type PracticeGroup,
  type PracticeItem,
  type PracticeSet,
} from '../lib/practice'
import type { ClassroomView } from '../lib/useClassroom'

const PAGE_SIZE = 30
/** Older weeks start folded. */
const OPEN_WEEKS = 2

const chipClass =
  'btn min-h-11 shrink-0 rounded-lg border border-line bg-card px-4 text-sm font-medium aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent'

export function PracticePage() {
  const { id = '' } = useParams()
  const view = useOpenClassroom(id)
  const [params] = useSearchParams()
  if (view === undefined) return null
  if (view === null) return <Navigate replace to="/" />
  const groups = practiceGroups(view.manifest, view.registry, view.banks, view.progress)
  const sets = practiceSets(groups)
  const set = sets.find((s) => s.id === params.get('set'))
  if (set) return <SetPage key={set.id} set={set} classroomId={id} />
  return (
    <>
      <ClassroomHeader view={view} title="Luyện tập" />
      {!view.registry && <NoContent id={id} />}
      {view.registry && !groups.length && (
        <p className="mt-8 text-muted">Lớp học chưa có kho bài tập nào.</p>
      )}
      {view.registry && groups.length > 0 && <Bank view={view} groups={groups} sets={sets} />}
    </>
  )
}

function Bank({
  view,
  groups,
  sets,
}: {
  view: ClassroomView
  groups: PracticeGroup[]
  sets: PracticeSet[]
}) {
  const { id } = view.classroom
  const [params, setParams] = useSearchParams()
  const all = groups.flatMap((g) => g.items)
  const review = needsReview(all)
  const filterKeys = ['group', 'type', 'level', 'show', 'concept']
  const isFiltering = filterKeys.some((key) => params.has(key))
  const showsFilters = isFiltering || params.has('filter')
  const toggleFilters = () =>
    setParams(
      (current) => {
        for (const key of [...filterKeys, 'filter']) current.delete(key)
        if (!showsFilters) current.set('filter', '1')
        return current
      },
      { replace: true },
    )
  const missing = groups.filter((g) => g.isMissing)
  const empty = groups.filter((g) => !g.isMissing && !g.items.length)

  return (
    <>
      {all.length > 0 && (
        <>
          {!isFiltering && <RandomRound items={all} classroomId={id} />}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {review.length > 0 && !isFiltering && (
              <div className="flex items-center">
                <Link to={sessionPath(id, pickSprint(review))} className={buttonClass('secondary')}>
                  <Zap size={16} aria-hidden />
                  Ôn chỗ yếu ({Math.min(SPRINT_SIZE, review.length)} bài)
                </Link>
                <InfoTip about="Ôn chỗ yếu">
                  <p>
                    Lấy tối đa {SPRINT_SIZE} bài dưới {PASS_PCT}% hoặc thuộc chủ đề bạn còn yếu, bài
                    cần ôn nhất đứng trước.
                  </p>
                </InfoTip>
              </div>
            )}
            <Button variant="secondary" aria-expanded={showsFilters} onClick={toggleFilters}>
              <ListFilter size={16} aria-hidden />
              {showsFilters ? 'Đóng bộ lọc' : 'Tìm bài lẻ'}
            </Button>
          </div>
          {showsFilters && <Filters groups={groups} classroomId={id} />}
          {!isFiltering && (
            <Weeks sets={sets} currentWeek={view.registry?.current_week} classroomId={id} />
          )}
        </>
      )}
      {!all.length && !missing.length && (
        <p className="mt-6 text-muted">Lớp học chưa có bài tập nào.</p>
      )}
      {!isFiltering && (missing.length > 0 || (empty.length > 0 && all.length > 0)) && (
        <div className="mt-6 space-y-2 text-sm text-muted">
          {missing.length > 0 && (
            <p>
              Chưa tải được: {missing.map((g) => g.title).join(', ')}. Hãy bấm Làm mới lớp học trong
              Quản lý lớp.
            </p>
          )}
          {empty.length > 0 && all.length > 0 && (
            <p>Sẽ có bài sau: {empty.map((g) => g.title).join(', ')}.</p>
          )}
        </div>
      )}
    </>
  )
}

function RandomRound({ items, classroomId }: { items: PracticeItem[]; classroomId: string }) {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const choice = randomChoice(params, items)
  const weeks = weeksOf(items).reverse()
  const change = (size: number, chosen: number[]) =>
    setParams(
      (current) => {
        current.set('size', String(size))
        current.delete('week')
        for (const week of chosen) current.append('week', String(week))
        return current
      },
      { replace: true },
    )
  const start = () => {
    const from = new URLSearchParams([
      ['size', String(choice.size)],
      ...choice.weeks.map((week) => ['week', String(week)]),
    ])
    // The page keeps the choices too, for the phone's back button.
    change(choice.size, choice.weeks)
    void navigate(sessionPath(classroomId, pickRandom(choice.items, choice.size), String(from)))
  }
  return (
    <section
      aria-labelledby="random-title"
      className="mt-6 space-y-3 panel p-4 md:p-5"
    >
      <div className="flex items-center gap-3">
        <Tile tone={2}>
          <Shuffle size={20} aria-hidden />
        </Tile>
        <h2 id="random-title" className="text-lg font-semibold">
          Làm ngẫu nhiên
        </h2>
        <InfoTip about="Làm ngẫu nhiên">
          <p>
            Trộn bài từ mọi bộ đề của lớp. Kết quả vẫn tính vào từng bộ đề, và mỗi lượt lấy các bài
            khác nhau.
          </p>
        </InfoTip>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {choice.sizes.length > 0 && (
          <div role="group" aria-label="Số bài" className="flex flex-wrap gap-2">
            {[...choice.sizes, 0].map((size) => (
              <button
                key={size}
                type="button"
                aria-pressed={size === choice.size}
                onClick={() => change(size, choice.weeks)}
                className={chipClass}
              >
                {size ? `${size} bài` : `Tất cả (${choice.count})`}
              </button>
            ))}
          </div>
        )}
        <Button onClick={start} className="max-md:w-full md:ml-auto">
          <Shuffle size={16} aria-hidden />
          Bắt đầu {choice.size || choice.count} bài
        </Button>
      </div>
      {weeks.length > 1 && (
        <details>
          <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1.5 text-sm">
            <ChevronRight size={16} aria-hidden className="fold" />
            {choice.weeks.length
              ? `Lấy từ tuần ${[...choice.weeks].reverse().join(', ')}`
              : 'Lấy từ mọi tuần'}
          </summary>
          <div role="group" aria-label="Tuần" className="flex flex-wrap gap-2">
            {weeks.map((week) => {
              const isChosen = choice.weeks.includes(week)
              return (
                <button
                  key={week}
                  type="button"
                  aria-pressed={isChosen}
                  onClick={() =>
                    change(
                      choice.size,
                      isChosen
                        ? choice.weeks.filter((w) => w !== week)
                        : [...choice.weeks, week],
                    )
                  }
                  className={chipClass}
                >
                  Tuần {week}
                </button>
              )
            })}
          </div>
        </details>
      )}
    </section>
  )
}

function Weeks({
  sets,
  currentWeek,
  classroomId,
}: {
  sets: PracticeSet[]
  currentWeek?: number
  classroomId: string
}) {
  const weeks = [...new Set(sets.map((s) => s.week))]
  return (
    <div className="mt-8 space-y-6">
      {weeks.map((week, i) => {
        const own = sets.filter((s) => s.week === week)
        const total = own.reduce((sum, s) => sum + s.items.length, 0)
        const passed = own.reduce((sum, s) => sum + s.passed, 0)
        return (
          <details key={week} open={i < OPEN_WEEKS} className="@container">
            <summary className="flex min-h-12 cursor-pointer items-center gap-3">
              <Tile tone={week}>{week}</Tile>
              <h2 className="text-lg font-semibold">Tuần {week}</h2>
              <span className="text-sm text-muted">
                {week === currentWeek && 'Tuần này, '}
                {passed}/{total} bài đã đạt
              </span>
              <ChevronRight size={20} aria-hidden className="fold ml-auto shrink-0 text-muted" />
            </summary>
            <ul className="mt-2 grid gap-5 @xl:grid-cols-2">
              {own.map((set) => (
                <SetCard key={set.id} set={set} classroomId={classroomId} />
              ))}
            </ul>
          </details>
        )
      })}
    </div>
  )
}

const setPath = (classroomId: string, set: PracticeSet) =>
  `/classrooms/${classroomId}/practice?${new URLSearchParams({ set: set.id })}`

function SetProgress({ set }: { set: PracticeSet }) {
  return (
    <div aria-hidden className="bar">
      <div
        className="bar-fill"
        style={{ width: `${(set.passed / set.items.length) * 100}%` }}
      />
    </div>
  )
}

function SetCard({ set, classroomId }: { set: PracticeSet; classroomId: string }) {
  const total = set.items.length
  const isNew = set.items.every((p) => p.score === undefined)
  const types = [...new Set(set.items.map((p) => blockTypeLabels[p.item.block.block_type]))]
  return (
    <li className="relative flex flex-col overflow-hidden panel panel-link has-[h3_a:focus-visible]:outline-2 has-[h3_a:focus-visible]:outline-accent">
      <CoverArt index={set.cover} className="h-16" />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 font-medium break-words">
            <Link
              to={setPath(classroomId, set)}
              className="after:absolute after:inset-0 after:rounded-2xl"
            >
              {set.title}
            </Link>
          </h3>
          {isNew && <Badge tone="accent">Chưa làm</Badge>}
          {set.passed === total && (
            <Badge tone="good">
              <CheckCircle2 size={12} aria-hidden /> Đã xong
            </Badge>
          )}
        </div>
        <p className="text-sm text-muted">{types.join(', ')}</p>
        <div className="mt-auto space-y-2">
          <p className="text-sm">
            {total} bài, đã đạt {set.passed}
          </p>
          <SetProgress set={set} />
        </div>
      </div>
    </li>
  )
}

function SetPage({ set, classroomId }: { set: PracticeSet; classroomId: string }) {
  const { items } = set
  const rest = remaining(items)
  const isPartial = rest.items.length > 0 && rest.items.length < items.length
  const from = String(new URLSearchParams({ set: set.id }))
  const run = (list: PracticeItem[]) =>
    sessionPath(
      classroomId,
      list.map((p) => p.item.exercise_id),
      from,
    )
  return (
    <>
      <Link
        to={`/classrooms/${classroomId}/practice`}
        className="-ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft size={18} aria-hidden />
        Các bộ đề
      </Link>
      <header className="mt-2 space-y-3">
        <CoverArt index={set.cover} className="h-20 rounded-2xl" />
        <div>
          <p className="text-sm text-muted">Tuần {set.week}</p>
          <h1 className="text-2xl font-bold break-words">{set.title}</h1>
        </div>
        {set.description && <p className="max-w-prose text-sm text-muted">{set.description}</p>}
        <p className="text-sm">
          {items.length} bài, đã đạt {set.passed}
        </p>
        <SetProgress set={set} />
        <div className="flex flex-wrap gap-2">
          {isPartial && (
            <Link to={run(rest.items)} className={buttonClass()}>
              <Play size={16} aria-hidden />
              {rest.kind === 'new'
                ? `Làm tiếp ${rest.items.length} bài chưa làm`
                : `Làm lại ${rest.items.length} bài chưa đạt`}
            </Link>
          )}
          <Link to={run(items)} className={buttonClass(isPartial ? 'secondary' : 'primary')}>
            {!isPartial && <Play size={16} aria-hidden />}
            Làm cả bộ {items.length} bài
          </Link>
        </div>
      </header>
      <h2 className="title mt-8 text-lg font-semibold">Các bài trong bộ</h2>
      <ItemList items={items} classroomId={classroomId} from={from} />
    </>
  )
}

/** For finding single exercises across all sets. */
function Filters({ groups, classroomId }: { groups: PracticeGroup[]; classroomId: string }) {
  const [params, setParams] = useSearchParams()
  const all = groups.flatMap((g) => g.items)
  // Values that no exercise has any more, such as after a sync, still show so they can be undone.
  const filter = {
    group: params.get('group') ?? '',
    type: params.get('type') ?? '',
    level: params.get('level') ?? '',
    show: params.get('show') ?? '',
    concept: params.get('concept') ?? '',
  }
  const isFiltering = Object.values(filter).some(Boolean)
  const items = filterItems(all, { ...filter, level: Number(filter.level) })
  const set = (key: keyof typeof filter) => (value: string) =>
    setParams(
      (current) => {
        if (value) current.set(key, value)
        else current.delete(key)
        // Keeps the filters open when the last one is cleared.
        current.set('filter', '1')
        return current
      },
      { replace: true },
    )
  const values = <T extends string | number>(of: (p: PracticeItem) => T[], selected: string) =>
    [...new Set([...all.flatMap(of).map(String), ...(selected ? [selected] : [])])].sort((a, b) =>
      a.localeCompare(b, 'vi', { numeric: true }),
    )
  const types = values((p) => [p.item.block.block_type], filter.type)
  const levels = values((p) => [p.item.difficulty_level], filter.level)
  const concepts = values((p) => p.item.concept_tags, filter.concept)
  const from = String(new URLSearchParams(Object.entries(filter).filter(([, value]) => value)))
  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Select
          label="Nhóm bài"
          value={filter.group}
          onChange={set('group')}
          options={groups.filter((g) => g.items.length).map((g) => [g.slug, g.title])}
        />
        <Select
          label="Trạng thái"
          value={filter.show}
          onChange={set('show')}
          options={Object.entries(showOptions)}
        />
        <Select
          label="Dạng bài"
          value={filter.type}
          onChange={set('type')}
          options={types.map((t) => [t, blockTypeLabels[t as keyof typeof blockTypeLabels] ?? t])}
        />
        <Select
          label="Độ khó"
          value={filter.level}
          onChange={set('level')}
          options={levels.map((l) => [l, `${l}/10`])}
        />
        <Select
          label="Chủ đề"
          value={filter.concept}
          onChange={set('concept')}
          options={concepts.map((c) => [c, tagLabel(c)])}
        />
      </div>
      {isFiltering && (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-muted">
              {items.length ? `Tìm thấy ${items.length} bài` : 'Không có bài nào khớp bộ lọc.'}
            </p>
            {items.length > 0 && (
              <Link
                to={sessionPath(classroomId, pickSprint(items, SET_SIZE), from)}
                className={buttonClass()}
              >
                <Play size={16} aria-hidden />
                Làm {Math.min(SET_SIZE, items.length)} bài
              </Link>
            )}
          </div>
          <ItemList key={from} items={items} classroomId={classroomId} from={from} />
        </>
      )}
    </>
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

function ItemList({
  items,
  classroomId,
  from,
}: {
  items: PracticeItem[]
  classroomId: string
  from: string
}) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  return (
    <>
      <ul className="mt-4 space-y-4">
        {items.slice(0, limit).map((p) => (
          <ItemCard
            key={`${p.group}/${p.item.exercise_id}`}
            practice={p}
            href={sessionPath(classroomId, [p.item.exercise_id], from)}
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
    <li className="relative flex gap-3 panel panel-link p-4">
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
