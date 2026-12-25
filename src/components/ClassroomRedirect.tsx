import { Navigate } from 'react-router'
import { lastClassroomId, useClassrooms } from '../lib/useClassroom'

/** A tab address without a classroom: continues with the classroom opened last. */
export function ClassroomRedirect({ section }: { section: 'roadmap' | 'practice' | 'progress' }) {
  const classrooms = useClassrooms()
  if (!classrooms) return null
  const target = classrooms.find((c) => c.id === lastClassroomId()) ?? classrooms[0]
  return <Navigate replace to={target ? `/classrooms/${target.id}/${section}` : '/'} />
}
