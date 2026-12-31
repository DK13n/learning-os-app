import { lazy, Suspense, type ReactNode } from 'react'
import { createBrowserRouter, Navigate } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { ClassroomRedirect, Home } from './components/ClassroomRedirect'
import { Shell } from './components/Shell'
import { FeedbackPage } from './pages/FeedbackPage'
import { HubPage } from './pages/HubPage'
import { ManagePage } from './pages/ManagePage'
import { PrivacyPage } from './pages/PrivacyPage'
import { ProgressPage } from './pages/ProgressPage'
import { RoadmapPage } from './pages/RoadmapPage'
import { SettingsPage } from './pages/SettingsPage'

// These carry KaTeX and the exercise code, which the other pages do not need.
const LessonPage = lazy(() => import('./pages/LessonPage').then((m) => ({ default: m.LessonPage })))
const GuidePage = lazy(() => import('./pages/GuidePage').then((m) => ({ default: m.GuidePage })))
const FeaturesPage = lazy(() =>
  import('./pages/FeaturesPage').then((m) => ({ default: m.FeaturesPage })),
)
const PracticePage = lazy(() =>
  import('./pages/PracticePage').then((m) => ({ default: m.PracticePage })),
)
const PracticeSessionPage = lazy(() =>
  import('./pages/PracticeSessionPage').then((m) => ({ default: m.PracticeSessionPage })),
)
const loading = (page: ReactNode) => (
  <Suspense fallback={<p className="text-muted">Đang tải.</p>}>{page}</Suspense>
)

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: '/', element: <Home /> },
      { path: '/classrooms', element: <HubPage /> },
      { path: '/roadmap', element: <ClassroomRedirect section="roadmap" /> },
      { path: '/classrooms/:id/roadmap', element: <RoadmapPage /> },
      { path: '/classrooms/:id/lessons/:lessonId', element: loading(<LessonPage />) },
      { path: '/practice', element: <ClassroomRedirect section="practice" /> },
      { path: '/classrooms/:id/practice', element: loading(<PracticePage />) },
      { path: '/classrooms/:id/practice/session', element: loading(<PracticeSessionPage />) },
      { path: '/progress', element: <ClassroomRedirect section="progress" /> },
      { path: '/classrooms/:id/progress', element: <ProgressPage /> },
      { path: '/classrooms/:id/feedback', element: <FeedbackPage /> },
      { path: '/classrooms/:id/manage', element: <ManagePage /> },
      { path: '/settings', element: <Navigate replace to="/settings/account" /> },
      { path: '/settings/:group', element: <SettingsPage /> },
      { path: '/guide', element: loading(<GuidePage />) },
      { path: '/guide/features', element: loading(<FeaturesPage />) },
      { path: '/privacy', element: <PrivacyPage /> },
      { path: '*', element: <Navigate replace to="/" /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
