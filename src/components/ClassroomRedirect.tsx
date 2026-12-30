import { Navigate, useLocation } from 'react-router'
import { lastClassroomId, useClassrooms } from '../lib/useClassroom'
import { HubPage } from '../pages/HubPage'

/** A tab address without a classroom: continues with the classroom opened last. */
export function ClassroomRedirect({ section }: { section: 'roadmap' | 'practice' | 'progress' }) {
  const classrooms = useClassrooms()
  if (!classrooms) return null
  const target = classrooms.find((c) => c.id === lastClassroomId()) ?? classrooms[0]
  return <Navigate replace to={target ? `/classrooms/${target.id}/${section}` : '/'} />
}

/**
 * Opens the classroom used last, or the list for people who have not opened one. Invite links and
 * sign-in errors arrive here as parameters and stay on the list.
 */
export function Home() {
  const classrooms = useClassrooms()
  const { search } = useLocation()
  if (!classrooms) return null
  const last = !search && classrooms.find((c) => c.id === lastClassroomId())
  return last ? <Navigate replace to={`/classrooms/${last.id}/roadmap`} /> : <HubPage />
}
