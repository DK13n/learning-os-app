import type { AttemptResult } from '../../lib/grading/score'

export interface ClassroomContext {
  classroomId: string
  /** Language being learned, used for speech when a block does not name one. */
  targetLang: string
}

export interface BlockProps<B> {
  block: B
  classroomContext: ClassroomContext
  onAttempt?: (result: AttemptResult) => void
  /** Score of the latest recorded attempt, from this or an earlier visit. */
  previousScore?: number
}
