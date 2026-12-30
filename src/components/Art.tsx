import { useId, type CSSProperties, type ReactNode } from 'react'
import { classKind } from '../lib/classKind'
import { classColor, useLook, type Look } from '../lib/look'
import type { Classroom } from '../services/cache/db'

/*
 * Decoration only: drawn in code so that it is small and works offline, and always hidden from
 * screen readers. Colors that depend on the look or on dark mode are CSS variables.
 */

const YELLOW = '#ffc24b'
const CORAL = '#ff7f6b'
const MINT = '#3cc4a4'
const INDIGO = '#5e68e8'

/** Repeatable pseudo-random numbers, so a cover looks the same on every visit. */
function sequence(seed: number) {
  let state = (seed + 1) * 48271
  return (below: number) => {
    state = (state * 48271 + 11) % 2147483647
    return state % below
  }
}

const TILE = 48
const TILES = 24

/** One tile of the pattern: a shape with a lighter or darker detail on it. */
function shapeTile(kind: number, x: number, fill: string) {
  const light = { fill: '#fff', fillOpacity: 0.45 }
  const shade = { fill: '#0b0d2e', fillOpacity: 0.22 }
  const cx = x + 24
  switch (kind) {
    case 0:
      return (
        <>
          <circle cx={cx} cy={24} r={18} fill={fill} />
          <path d={`M${x + 6} 24a18 18 0 0 0 36 0z`} {...shade} />
          <circle cx={cx} cy={24} r={6} fill="#fff" fillOpacity={0.8} />
        </>
      )
    case 1:
      return [24, 16, 8].map((r, i) => (
        <path key={r} d={`M${cx - r} 48a${r} ${r} 0 0 1 ${2 * r} 0z`} fill={fill} {...(i === 1 && light)} />
      ))
    case 2:
      return (
        <>
          <path d={`M${x} 48V0a48 48 0 0 1 48 48z`} fill={fill} />
          <path d={`M${x} 48V24a24 24 0 0 1 24 24z`} {...light} />
        </>
      )
    case 3:
      return (
        <>
          <path d={`M${x} 48L${cx} 4l24 44z`} fill={fill} />
          <path d={`M${cx} 4l24 44h-24z`} {...shade} />
        </>
      )
    case 4:
      return [0, 1, 2, 3].map((i) => (
        <rect key={i} x={x + 4 + i * 11} width={6} height={48} fill={fill} />
      ))
    case 5:
      return Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={x + 10 + (i % 3) * 14} cy={10 + Math.floor(i / 3) * 14} r={3.5} fill={fill} />
      ))
    default:
      return (
        <>
          <rect x={x + 6} y={6} width={36} height={36} fill={fill} transform={`rotate(45 ${cx} 24)`} />
          <circle cx={cx} cy={24} r={9} {...light} />
        </>
      )
  }
}

function ShapesCover({ index }: { index: number }) {
  const next = sequence(index)
  const fills = [YELLOW, CORAL, INDIGO, MINT].filter((_, i) => i !== [0, 3, 1, 2][index % 4])
  let last = -1
  return Array.from({ length: TILES }, (_, i) => {
    // Never the same shape twice in a row.
    let kind = next(7)
    if (kind === last) kind = (kind + 1) % 7
    last = kind
    return <g key={i}>{shapeTile(kind, i * TILE, fills[(i + next(2)) % fills.length]!)}</g>
  })
}

/** Small pen drawings, each within a 48 by 48 square. */
const doodles = [
  // Star, wave, pencil, light bulb, heart, spiral, lightning, book, speech bubble, leaf.
  'M24 9l4.5 9.5 10.5 1.2-7.8 7 2.2 10.3-9.4-5.3-9.4 5.3 2.2-10.3-7.8-7 10.5-1.200z',
  'M5 28q6-14 12.5 0t12.5 0t12.5 0M8 38h26',
  'M10 38l3-9 20-20 6 6-20 20zM29 13l6 6M13 29l6 6',
  'M18 32c0-5-6-7-6-14a12 12 0 0 1 24 0c0 7-6 9-6 14zM19 37h10M21 41h6M24 32v-10l-4-4M24 22l4-4',
  'M24 38C8 27 10 13 18 13q5 0 6 6q1-6 6-6c8 0 10 14-6 25z',
  'M25 25q-4-4-6 1t6 7q10 0 9-10t-13-10q-13 2-11 15t16 13',
  'M27 7L13 27h9l-3 15 16-21h-10z',
  'M24 15q-7-5-16-3v24q9-2 16 3q7-5 16-3V12q-9-2-16 3zM24 15v24M13 19l6 1M13 25l6 1M29 20l6-1',
  'M9 11h30v20H24l-8 8v-8H9zM16 18h16M16 24h10',
  'M10 38Q8 14 38 10Q38 36 14 34M10 38L28 20M20 28v-8M20 28h9',
]

function NotebookCover({ index }: { index: number }) {
  const next = sequence(index + 3)
  const start = next(doodles.length)
  return (
    <>
      <Grid />
      {Array.from({ length: Math.ceil((TILES * TILE) / 58) }, (_, i) => (
        <path
          key={i}
          d={doodles[(start + i * 3) % doodles.length]}
          transform={`translate(${i * 58 + 8} ${(i % 2) * 6 - 3}) rotate(${next(24) - 12} 24 24)`}
          fill={i % 3 === 0 ? '#fff' : 'none'}
          fillOpacity={0.55}
          stroke={`var(--doodle-${((index + (i % 3 === 2 ? 1 : 0)) % 4) + 1})`}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </>
  )
}

/** A closed curve that wobbles like a contour line on a map. */
function ring(cx: number, cy: number, r: number, seed: number) {
  const points = Array.from({ length: 90 }, (_, i) => {
    const a = (i / 90) * 2 * Math.PI
    const d = r * (1 + 0.13 * Math.sin(3 * a + seed) + 0.07 * Math.sin(5 * a + seed * 2))
    return `${(cx + d * 1.35 * Math.cos(a)).toFixed(1)} ${(cy + d * Math.sin(a)).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}

function ContourCover({ index }: { index: number }) {
  const next = sequence(index)
  const line = `var(--doodle-${(index % 4) + 1})`
  const peaks = Array.from({ length: 7 }, (_, i) => [i * 165 + 50 + next(60), 8 + next(34)] as const)
  return (
    <>
      {peaks.map(([x, y], i) => (
        <g key={x} fill={line} fillOpacity={0.1} stroke={line} strokeWidth={1.2} strokeLinejoin="round">
          {[58, 46, 35, 25, 16, 8].map((r) => (
            <path key={r} d={ring(x, y, r, index + i)} />
          ))}
          <path d={`M${x - 4} ${y + 3}l4-7 4 7z`} fill="#fff" fillOpacity={0.9} stroke="none" />
        </g>
      ))}
      <path
        d={`M${peaks.map(([x, y]) => `${x} ${y}`).join('L')}`}
        fill="none"
        stroke="#fff"
        strokeOpacity={0.7}
        strokeWidth={1.6}
        strokeDasharray="2 6"
        strokeLinecap="round"
      />
    </>
  )
}

function Grid() {
  const id = useId()
  return (
    <>
      <pattern id={id} width={14} height={14} patternUnits="userSpaceOnUse">
        <path d="M14 0H0V14" fill="none" stroke="currentColor" strokeOpacity={0.13} />
      </pattern>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </>
  )
}

const covers: Record<Look, (props: { index: number }) => ReactNode> = {
  shapes: ShapesCover,
  notebook: NotebookCover,
  contour: ContourCover,
}

/** A patterned strip; neighbouring indexes get different colors and patterns. */
export function CoverArt({ index, className = '' }: { index: number; className?: string }) {
  const Cover = covers[useLook()]
  return (
    <span
      aria-hidden
      className={`block shrink-0 overflow-hidden ${className}`}
      style={{ backgroundColor: `var(--cover-${(index % 4) + 1})` }}
    >
      <svg
        className="size-full"
        viewBox={`0 0 ${TILE * TILES} ${TILE}`}
        preserveAspectRatio="xMinYMid slice"
      >
        <Cover index={index} />
      </svg>
    </span>
  )
}

const WHITE = { fill: '#fff' }

const heroes: Record<Look, ReactNode> = {
  shapes: (
    <>
      <path d="M0 120a60 60 0 0 1 60-60v60z" {...WHITE} fillOpacity={0.12} />
      <g {...WHITE} fillOpacity={0.5}>
        {Array.from({ length: 12 }, (_, i) => (
          <circle key={i} cx={74 + (i % 4) * 11} cy={18 + Math.floor(i / 4) * 11} r={2} />
        ))}
      </g>
      <rect x={60} y={60} width={60} height={60} fill={CORAL} />
      <path d="M60 60h60l-60 60z" fill="#0b0d2e" fillOpacity={0.25} />
      <circle cx={90} cy={90} r={11} {...WHITE} />
      <path d="M120 120a60 60 0 0 1 120 0z" fill={YELLOW} />
      <path d="M145 120a35 35 0 0 1 70 0z" {...WHITE} fillOpacity={0.5} />
      <path d="M165 120a15 15 0 0 1 30 0z" fill={CORAL} />
      <circle cx={150} cy={28} r={20} fill="none" stroke={MINT} strokeWidth={8} />
      <g fill={MINT}>
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={240 + i * 15} y={60} width={8} height={60} />
        ))}
      </g>
      <path d="M180 60V0a60 60 0 0 1 60 60z" {...WHITE} fillOpacity={0.22} />
      <path d="M240 60L270 6l30 54z" fill={YELLOW} />
      <path d="M270 6l30 54h-30z" fill="#0b0d2e" fillOpacity={0.2} />
      <path d="M300 0h40v60a40 60 0 0 1-40-60z" fill={CORAL} />
      <path d="M300 120V60h40a40 60 0 0 1-40 60z" {...WHITE} fillOpacity={0.3} />
    </>
  ),
  notebook: (
    <>
      {/* A torn-off page, a pencil and small notes around them. */}
      <g transform="rotate(5 250 66)">
        <path d="M204 14h92v98l-10-5-10 5-11-5-11 5-10-5-11 5-10-5-9 5-10-5-10 5z" fill="#fffdf5" />
        <path d="M218 14v93" stroke="#f29ba9" strokeWidth={1.5} />
        <g stroke="#a9c8e8" strokeWidth={1.3}>
          {[34, 48, 62, 76, 90].map((y) => (
            <path key={y} d={`M208 ${y}h84`} />
          ))}
        </g>
        <g fill="none" stroke="#1d3a2f" strokeWidth={2.3} strokeLinecap="round">
          <path d="M226 31q5-9 10 0t10 0t10 0M226 45h40M226 59h52M226 73l5 5 9-12" />
        </g>
        <rect x={234} y={6} width={34} height={14} fill="#ffd84d" fillOpacity={0.85} transform="rotate(-4 250 13)" />
      </g>
      <g transform="rotate(38 172 66)" stroke="#1d3a2f" strokeWidth={2} strokeLinejoin="round">
        <path d="M136 58h58v16h-58z" fill="#ffc24b" />
        <path d="M136 66h58" fill="none" strokeOpacity={0.35} />
        <path d="M194 58l18 8-18 8z" fill="#ffe9c7" />
        <path d="M206 63.500l6 2.5-6 2.500z" fill="#1d3a2f" />
        <path d="M126 58h10v16h-10z" fill="#ff9aa8" />
      </g>
      <g fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.7}>
        <path d="M112 24l4.5 9.5 10 1.3-7.5 7 2 10-9-5-9 5 2-10-7.5-7 10-1.300z" fill="#ffd84d" fillOpacity={0.8} />
        <path d="M70 92q8-16 16 0t16 0t16 0" />
        <path d="M78 58l7-15 7 15M81 53h8" />
        <path d="M318 26v14M311 33h14M322 92a7 7 0 1 1-14 0a7 7 0 1 1 14 0" />
      </g>
    </>
  ),
  contour: (
    <>
      <circle cx={262} cy={34} r={17} fill="#ffb066" />
      <circle cx={262} cy={34} r={25} fill="none" stroke="#ffb066" strokeOpacity={0.5} strokeDasharray="2 5" />
      <g fill="none" stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.2} strokeLinecap="round">
        <path d="M60 30h6M63 27v6M110 16h5M112.5 13.500v5M176 22h6M179 19v6M320 22h5M322.5 19.500v5" />
      </g>
      {/* Three ranges, darker towards the front, with contour lines on their slopes. */}
      <path d="M40 120L104 52l30 28 44-52 52 58 36-34 74 68z" fill="currentColor" fillOpacity={0.14} />
      <path d="M178 28l14 16-9 5-8-5-10-1z" fill="#fff" fillOpacity={0.85} />
      <path d="M90 120l66-52 34 26 52-44 98 60v10z" fill="#4fd1c1" fillOpacity={0.35} />
      <g fill="none" stroke="currentColor" strokeOpacity={0.4} strokeWidth={1.2}>
        <path d="M124 104q32-26 62 0t62-18t92 18M112 112q40-20 74 0t70-14t84 16M206 82q36-26 66 0" />
      </g>
      <path d="M0 120q60-24 120-8t110-10t110 4v14z" fill="#0b2c38" fillOpacity={0.55} />
      <path d="M60 114q50-14 92-6t52-22 38-30" fill="none" stroke="#fff" strokeWidth={2} strokeDasharray="1 6" strokeLinecap="round" />
      <path d="M242 56V36" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
      <path d="M243 36l14 5-14 5z" fill="#ff7f6b" />
    </>
  ),
}

/** The texture behind the pages, faint enough for text on top of it. */
export function Backdrop() {
  const look = useLook()
  const id = useId()
  return (
    <svg aria-hidden className="backdrop pointer-events-none absolute inset-0 size-full text-edge dark:text-line">
      {look === 'shapes' && (
        <>
          <pattern id={id} width={260} height={240} patternUnits="userSpaceOnUse">
            <g fill="none" stroke="currentColor" strokeWidth={2.5} strokeOpacity={0.75}>
              <circle cx={30} cy={34} r={10} />
              <path d="M118 22l11 19h-22z" />
              <rect x={200} y={26} width={17} height={17} transform="rotate(20 208 34)" />
              <path d="M58 132a14 14 0 0 1 28 0z" />
              <path d="M226 128h16M234 120v16" />
              <path d="M136 206q6-10 12 0t12 0t12 0" />
            </g>
            <g fill="currentColor" fillOpacity={0.6}>
              <circle cx={164} cy={104} r={5} />
              <path d="M20 196v-18a18 18 0 0 1 18 18z" />
              <rect x={212} y={196} width={9} height={9} />
              {Array.from({ length: 9 }, (_, i) => (
                <circle key={i} cx={78 + (i % 3) * 8} cy={72 + Math.floor(i / 3) * 8} r={1.7} />
              ))}
            </g>
          </pattern>
          <rect width="100%" height="100%" fill={`url(#${id})`} />
        </>
      )}
      {look === 'notebook' && (
        <>
          <pattern id={id} width={26} height={26} patternUnits="userSpaceOnUse">
            <path d="M26 0H0V26" fill="none" stroke="currentColor" strokeOpacity={0.5} />
          </pattern>
          <pattern id={`${id}h`} width={40} height={78} patternUnits="userSpaceOnUse">
            <circle cx={18} cy={39} r={7} className="fill-card" stroke="currentColor" strokeWidth={2} />
          </pattern>
          <rect width="100%" height="100%" fill={`url(#${id})`} />
          {/* The margin line and punched holes need room beside the text. */}
          <g className="max-lg:hidden">
            <path d="M42 0V4000" stroke="#ef8a9b" strokeOpacity={0.6} strokeWidth={2} />
            <rect width={40} height="100%" fill={`url(#${id}h)`} />
          </g>
        </>
      )}
      {look === 'contour' && (
        <g fill="none" stroke="currentColor" strokeWidth={1.2} strokeOpacity={0.6}>
          {[
            [120, 700, 1],
            [980, 180, 4],
            [1500, 800, 2],
          ].flatMap(([x, y, seed]) =>
            Array.from({ length: 11 }, (_, i) => (
              <path key={`${x}-${i}`} d={ring(x!, y!, 26 + i * 34, seed! + i * 0.09)} />
            )),
          )}
        </g>
      )}
    </svg>
  )
}

/** A number or icon on a small shape of the look; tones 1 to 4. */
export function Tile({
  tone = 1,
  className = '',
  children,
}: {
  tone?: number
  className?: string
  children: ReactNode
}) {
  const n = ((tone - 1) % 4) + 1
  return (
    <span
      data-tone={n}
      className={`tile ${className}`}
      style={
        {
          '--tile-bg': `var(--cover-${n})`,
          '--tile-ink': `var(--tile-${n})`,
          backgroundColor: 'var(--tile-bg)',
        } as CSSProperties
      }
    >
      {children}
    </span>
  )
}

/** A colored banner. Its color follows the class, within limits that keep the text readable. */
export function Hero({
  color,
  className = '',
  role,
  children,
}: {
  color?: string
  className?: string
  role?: string
  children?: ReactNode
}) {
  const look = useLook()
  return (
    <div
      role={role}
      className={`hero relative overflow-hidden ${className}`}
      style={color ? ({ '--class-color': color } as CSSProperties) : undefined}
    >
      <HeroArt look={look} />
      {children && <div className="relative max-w-[60%]">{children}</div>}
    </div>
  )
}

export function HeroArt({ look }: { look: Look }) {
  return (
    <span aria-hidden className="absolute inset-0">
      {look === 'notebook' && (
        <svg className="absolute size-full">
          <Grid />
        </svg>
      )}
      <svg
        className="absolute inset-y-0 right-0 h-full w-3/5"
        viewBox="0 0 340 120"
        preserveAspectRatio="xMaxYMax meet"
      >
        {heroes[look]}
      </svg>
    </span>
  )
}

/** First letter of a class on its own color, with the sign of where the class lives. */
export function ClassMark({ classroom }: { classroom: Classroom }) {
  const { Icon, tone } = classKind(classroom)
  return (
    <span aria-hidden className="relative mr-2 inline-flex shrink-0">
      <span
        className="class-mark inline-flex size-8 items-center justify-center rounded-md text-sm font-semibold text-white"
        style={{ '--class-color': classColor(classroom) } as CSSProperties}
      >
        {[...classroom.title.trim()][0]?.toUpperCase()}
      </span>
      <span
        className="absolute -right-2.5 -bottom-1.5 inline-flex size-4.5 items-center justify-center rounded-full ring-2 ring-card"
        style={{ backgroundColor: `var(--cover-${tone})`, color: `var(--tile-${tone})` }}
      >
        <Icon size={11} strokeWidth={2.5} />
      </span>
    </span>
  )
}
