import {
  ChartColumn,
  Dumbbell,
  Map,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  SlidersHorizontal,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useMatch } from 'react-router'
import { withParam } from '../lib/panels'
import {
  lastClassroomId,
  rememberClassroom,
  useClassroom,
  useClassrooms,
} from '../lib/useClassroom'
import { AddClassroomDialog } from './AddClassroomDialog'
import { Backdrop } from './Art'
import { ClassroomDetails } from './ClassroomDetails'
import { ClassroomSwitcher } from './ClassroomSwitcher'
import { Bell } from './cloud/Bell'
import { CloudBanner } from './cloud/CloudAccount'
import { JoinDialog } from './cloud/JoinDialog'
import { ReconnectBanner } from './GoogleConnect'
import { SyncStatus } from './SyncStatus'
import { Toolbox, ToolboxButton } from './toolbox/StudyTools'
import { iconButtonClass } from './ui'

const COLLAPSED_KEY = 'learning-os.sidebar-collapsed'

const sections = [
  { section: 'roadmap', label: 'Lộ trình', Icon: Map },
  { section: 'practice', label: 'Luyện tập', Icon: Dumbbell },
  { section: 'progress', label: 'Tiến độ', Icon: ChartColumn },
]

/** The class everything outside the settings is about: the open one, else the one opened last. */
function useWorkspace() {
  const classrooms = useClassrooms()
  const match = useMatch('/classrooms/:id/:section/*')?.params
  const openId = match?.id
  const isKnown = classrooms?.some((c) => c.id === openId)
  useEffect(() => {
    if (openId && isKnown) rememberClassroom(openId)
  }, [openId, isKnown])
  const wanted = openId ?? lastClassroomId()
  return {
    classrooms,
    current: classrooms?.find((c) => c.id === wanted) ?? classrooms?.[0],
    /** The tab the open page belongs to; lessons and other class pages count as the roadmap. */
    section:
      match && (sections.some((s) => s.section === match.section) ? match.section : 'roadmap'),
  }
}
type Workspace = ReturnType<typeof useWorkspace>

export function Shell() {
  const workspace = useWorkspace()
  const { classrooms = [], current, section = 'roadmap' } = workspace
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  // It stays mounted between pages, so each one would open where the last was scrolled to.
  useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = 0
  }, [pathname])
  const isReading = /\/(lessons\/|practice\/session)|^\/privacy/.test(pathname)
  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <Sidebar workspace={workspace} />
      <header className="flex items-center gap-1 border-b border-line bg-card px-2 py-1 md:hidden">
        <div className="min-w-0 flex-1">
          <ClassroomSwitcher classrooms={classrooms} current={current} section={section} />
        </div>
        <Bell className={iconButtonClass} />
        <Link to="/settings" aria-label="Cài đặt" className={iconButtonClass}>
          <Settings size={20} aria-hidden />
        </Link>
      </header>
      <div className="relative isolate flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="absolute inset-0 -z-10">
          {/* Lessons and exercises keep a plain page to read on. */}
          {!isReading && <Backdrop />}
        </div>
        <ReconnectBanner />
        <CloudBanner />
        {/* Positioned, or the screen-reader text inside would stretch the document. */}
        <main ref={main} className="relative min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-4xl px-4 pt-6 pb-24 md:px-8 md:pt-10">
            <Outlet />
          </div>
        </main>
        {!pathname.startsWith('/guide') && <ToolboxButton />}
      </div>
      <ClassroomDetails />
      <Toolbox />
      {current && (
        <nav
          aria-label="Điều hướng chính"
          className="flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <ClassTabs
            workspace={workspace}
            className="min-h-14 flex-1 flex-col justify-center text-xs"
          />
        </nav>
      )}
      <AddClassroomDialog />
      <JoinDialog />
    </div>
  )
}

interface TabProps {
  to: string
  label: string
  Icon: typeof Map
  isOpen: boolean
  className: string
  iconOnly?: boolean
}

function Tab({ to, label, Icon, isOpen, className, iconOnly = false }: TabProps) {
  return (
    <Link
      to={to}
      title={iconOnly ? label : undefined}
      aria-label={iconOnly ? label : undefined}
      aria-current={isOpen ? 'page' : undefined}
      data-icon-only={iconOnly || undefined}
      className={`nav-tab flex items-center gap-1 rounded-lg ${className} ${
        isOpen
          ? 'font-medium text-accent-ink md:bg-accent-soft'
          : 'text-muted hover:text-ink md:hover:bg-soft'
      }`}
    >
      <span className="nav-icon">
        <Icon size={20} aria-hidden />
      </span>
      {!iconOnly && label}
    </Link>
  )
}

/** The pages of the current class. */
function ClassTabs({
  workspace: { current, section },
  ...props
}: { workspace: Workspace } & Pick<TabProps, 'className' | 'iconOnly'>) {
  const { search } = useLocation()
  if (!current) return null
  const isManaging = new URLSearchParams(search).get('details') === current.id
  return (
    <>
      {sections.map((s) => (
        <Tab
          key={s.section}
          {...props}
          label={s.label}
          Icon={s.Icon}
          to={`/classrooms/${current.id}/${s.section}`}
          isOpen={s.section === section}
        />
      ))}
      <Tab
        {...props}
        label="Quản lý lớp"
        Icon={SlidersHorizontal}
        to={withParam(search, 'details', current.id)}
        isOpen={isManaging}
      />
    </>
  )
}

function Sidebar({ workspace }: { workspace: Workspace }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1')
  const { classrooms = [], current, section = 'roadmap' } = workspace
  const active = useClassroom(current?.id ?? '')
  const { pathname } = useLocation()

  const toggle = () => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '0' : '1')
    setCollapsed(!collapsed)
  }
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose
  const tabClass = `min-h-11 text-sm ${collapsed ? 'justify-center' : 'gap-3 px-3'}`

  return (
    <aside
      className={`hidden shrink-0 flex-col gap-4 overflow-y-auto border-r border-line bg-card p-3 md:flex ${collapsed ? 'w-17' : 'w-64'}`}
    >
      <div className={`flex items-center gap-1 ${collapsed ? 'flex-col' : ''}`}>
        <div className="min-w-0 flex-1">
          <ClassroomSwitcher
            classrooms={classrooms}
            current={current}
            section={section}
            iconOnly={collapsed}
          />
        </div>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
          className={iconButtonClass}
        >
          <ToggleIcon size={20} aria-hidden />
        </button>
      </div>
      <nav aria-label="Điều hướng chính" className="flex flex-1 flex-col gap-1">
        <ClassTabs workspace={workspace} className={tabClass} iconOnly={collapsed} />
        <div className="mt-auto space-y-2">
          {!collapsed && active && (
            <div className="px-3">
              <SyncStatus view={active} />
            </div>
          )}
          <Bell
            label={collapsed ? undefined : 'Thông báo'}
            className={`flex w-full items-center rounded-lg text-muted hover:bg-soft hover:text-ink ${tabClass}`}
          />
          <Tab
            to="/settings"
            label="Cài đặt"
            Icon={Settings}
            isOpen={pathname.startsWith('/settings')}
            className={tabClass}
            iconOnly={collapsed}
          />
        </div>
      </nav>
    </aside>
  )
}
