import { useId, type ReactNode } from 'react'
import { useLook, type Look } from '../lib/look'
import type { Wait } from '../lib/roadmap'

/*
 * What gathers on a card while its lesson waits: a pile of blocks, loose sheets under a tile that is
 * circled in pen, or rising water. Decoration only; the badge on the card says the same in words.
 * Sizes and movement are in index.css, under `[data-wait]`.
 */

type Level = Wait['level']

const CELL = 16
/** Wide enough for the widest page. */
const COLUMNS = 58

/** How many blocks lie in a column: an uneven pile that is full at the bottom and grows upwards. */
const heightAt = (column: number, level: number) => {
  const jitter = (column * 7919 + 13) % 11
  return Math.max(0, level - (jitter < 3 ? 0 : jitter < 7 ? 1 : 2) + (level === 4 ? 1 : 0))
}

function block(kind: number, x: number): string {
  const c = CELL
  switch (kind) {
    case 0:
      return `M${x} ${c}V0h${c}v${c}z`
    case 1:
      return `M${x} ${c / 2}a${c / 2} ${c / 2} 0 1 1 ${c} 0a${c / 2} ${c / 2} 0 1 1 ${-c} 0z`
    case 2:
      return `M${x} ${c}L${x + c / 2} 0l${c / 2} ${c}z`
    default:
      return `M${x} ${c}V0a${c} ${c} 0 0 1 ${c} ${c}z`
  }
}

/** The blocks of one row as one path for each of the four colors. */
function rowPaths(row: number, level: number): string[] {
  const paths = ['', '', '', '']
  for (let column = 0; column < COLUMNS; column += 1) {
    const height = Math.min(4, heightAt(column, level))
    if (row >= height) continue
    const pick = column * 31 + row * 17
    // Only squares carry others; round and pointed ones lie on top.
    const kind = row < height - 1 ? 0 : pick % 4
    paths[(pick + (pick >> 3)) % 4] += block(kind, column * CELL)
  }
  return paths
}
const piles = ([1, 2, 3, 4] as const).map((level) =>
  Array.from({ length: level }, (_, row) => rowPaths(row, level)),
)

function Blocks({ level }: { level: Level }) {
  return (
    <svg className="wait-band" height={level * CELL} width="100%">
      {piles[level - 1]!.map((paths, row) => (
        <g key={row} transform={`translate(0 ${(level - 1 - row) * CELL})`}>
          <g className="wait-row" style={{ animationDelay: `${0.15 + row * 0.14}s` }}>
            {paths.map((d, i) => (
              <path key={i} d={d} fill={`var(--doodle-${i + 1})`} stroke="var(--color-card)" />
            ))}
          </g>
        </g>
      ))}
    </svg>
  )
}

const rings = [
  'M34 5C16 3 5 14 5 31s12 28 28 27 27-13 26-29S46 6 27 7',
  'M22 9C8 16 3 30 9 43s22 19 36 12 19-22 14-35S38 1 24 7',
  'M42 7C27 0 11 7 6 22s2 32 19 37 32-4 36-20S55 9 37 5',
  'M12 14C1 27 3 45 17 55s34 7 42-8S59 13 45 6 19 5 10 17',
]

function Papers({ level }: { level: Level }) {
  return (
    <>
      <svg className="wait-rings" viewBox="0 0 64 64">
        {rings.slice(0, level).map((d, i) => (
          <path key={d} d={d} pathLength={1} style={{ animationDelay: `${0.2 + i * 0.3}s` }} />
        ))}
      </svg>
      {Array.from({ length: level }, (_, i) => (
        <span
          key={i}
          className="wait-sheet"
          style={{
            top: `calc(100% + ${i * 6 + 1}px)`,
            left: `${6 + ((i * 5) % 7)}px`,
            right: `${4 + ((i * 3) % 8)}px`,
            rotate: `${i % 2 ? 0.35 : -0.35}deg`,
            background: `var(--cover-${(i % 4) + 1})`,
            animationDelay: `${0.15 + i * 0.12}s`,
          }}
        />
      ))}
    </>
  )
}

const WAVE = 96

function Water({ level }: { level: Level }) {
  const id = useId()
  return (
    <span className="wait-band wait-water">
      {[0, 1].map((layer) => (
        <svg key={layer} className="wait-wave" data-layer={layer} height="100%">
          <defs>
            <pattern id={`${id}${layer}`} width={WAVE} height={100} patternUnits="userSpaceOnUse">
              <path d={`M0 7q${WAVE / 4}-10 ${WAVE / 2} 0t${WAVE / 2} 0V100H0z`} />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill={`url(#${id}${layer})`} />
        </svg>
      ))}
      {level >= 3 && (
        <svg className="wait-boat" viewBox="0 0 32 28" width={32} height={28}>
          <path d="M15 2v17H4z" fill="#fff" stroke="var(--color-ink)" strokeLinejoin="round" />
          <path d="M18 6v13h9z" fill="var(--doodle-4)" stroke="var(--color-ink)" strokeLinejoin="round" />
          <path d="M2 21h28l-5 6H7z" fill="#6b4a2a" />
        </svg>
      )}
    </span>
  )
}

const scenes: Record<Look, (props: { level: Level }) => ReactNode> = {
  shapes: Blocks,
  notebook: Papers,
  contour: Water,
}

/** Goes last in an element with the class `waits` and the level in `data-wait`. */
export function WaitScene({ level }: { level: Level }) {
  const Scene = scenes[useLook()]
  return (
    <span aria-hidden className="wait-scene">
      <Scene level={level} />
    </span>
  )
}
