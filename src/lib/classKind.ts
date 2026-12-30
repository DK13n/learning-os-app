import { Cloud, FlaskConical, Lock } from 'lucide-react'
import type { Classroom } from '../services/cache/db'

/** Where a class lives. `tone` picks its color, see `Tile` in components/Art.tsx. */
export function classKind({ mode, cloud }: Pick<Classroom, 'mode' | 'cloud'>) {
  if (mode === 'demo') return { label: 'Lớp mẫu', Icon: FlaskConical, tone: 3 }
  if (mode === 'cloud') {
    const label = cloud?.role === 'owner' ? 'Lớp online của bạn' : 'Lớp online'
    return { label, Icon: Cloud, tone: 4 }
  }
  return { label: 'Lớp riêng tư', Icon: Lock, tone: 1 }
}
