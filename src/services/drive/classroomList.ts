import { z } from 'zod'
import { db, type Classroom } from '../cache/db'
import { addClassroom } from './classroomSync'

/** Links only: no progress, keys or account, so the file is safe to pass between devices. */
const listSchema = z.object({
  file_type: z.literal('classroom_list'),
  schema_version: z.literal('1.0.0'),
  exported_at: z.string(),
  classrooms: z.array(z.object({ folder_id: z.string().min(10), title: z.string() })),
})
export type ClassroomList = z.infer<typeof listSchema>

export const toClassroomList = (classrooms: Classroom[]): ClassroomList => ({
  file_type: 'classroom_list',
  schema_version: '1.0.0',
  exported_at: new Date().toISOString(),
  classrooms: classrooms
    // Those of the online store come with signing in.
    .filter((c) => c.mode !== 'demo' && c.mode !== 'cloud')
    .map((c) => ({ folder_id: c.id, title: c.title })),
})

/** Undefined if the text is not an exported list. */
export function parseClassroomList(text: string): ClassroomList | undefined {
  try {
    return listSchema.parse(JSON.parse(text.replace(/^\uFEFF/, '')))
  } catch {
    return undefined
  }
}

export interface ImportOutcome {
  title: string
  status: 'added' | 'existing' | 'failed'
  error?: unknown
}

/** Adds the classrooms this device lacks. One that fails does not stop the others. */
export async function importClassroomList({ classrooms }: ClassroomList): Promise<ImportOutcome[]> {
  const outcomes: ImportOutcome[] = []
  for (const { folder_id: id, title } of classrooms) {
    if (await db.classrooms.get(id)) {
      outcomes.push({ title, status: 'existing' })
      continue
    }
    try {
      await addClassroom(id)
      outcomes.push({ title, status: 'added' })
    } catch (error) {
      outcomes.push({ title, status: 'failed', error })
    }
  }
  return outcomes
}
