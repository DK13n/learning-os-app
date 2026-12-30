import {
  ChartColumn,
  Dumbbell,
  GraduationCap,
  Map,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet, useMatch } from 'react-router'
import { useClassroom, useClassrooms } from '../lib/useClassroom'
import { AddClassroomDialog } from './AddClassroomDialog'
import { ClassroomDetails } from './ClassroomDetails'
import { CloudBanner } from './cloud/CloudAccount'
import { JoinDialog } from './cloud/JoinDialog'
import { ReconnectBanner } from './GoogleConnect'
import { SyncStatus } from './SyncStatus'
import { Toolbox, ToolboxButton } from './toolbox/StudyTools'
import { iconButtonClass } from './ui'

const COLLAPSED_KEY = 'learning-os.sidebar-collapsed'

const tabs = [
  { to: '/', label: 'Lớp học', Icon: GraduationCap },
  { to: '/roadmap', label: 'Lộ trình', Icon: Map },
  { to: '/practice', label: 'Luyện tập', Icon: Dumbbell },
  { to: '/progress', label: 'Tiến độ', Icon: ChartColumn },
]
/** Phones reach Settings from the classroom list; the bottom bar keeps to four tabs. */
const settingsTab = { to: '/settings', label: 'Cài đặt', Icon: Settings }

/** The tab that the open classroom page belongs to. */
function useSection(): string | undefined {
  const section = useMatch('/classrooms/:id/:section/*')?.params.section
  // Not every class has the pages beyond the tabs.
  return tabs.some((tab) => tab.to === `/${section}`) ? section : section && 'roadmap'
}

export function Shell() {
  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <Sidebar />
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <ReconnectBanner />
        <CloudBanner />
        {/* Positioned, or the screen-reader text inside would stretch the document. */}
        <main className="relative min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-4xl px-4 pt-6 pb-24 md:px-8 md:pt-10">
            <Outlet />
          </div>
        </main>
        <ToolboxButton />
      </div>
      <ClassroomDetails />
      <Toolbox />
      <nav
        aria-label="Điều hướng chính"
        className="flex border-t border-line bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {tabs.map((tab) => (
          <Tab key={tab.to} {...tab} className="min-h-14 flex-1 flex-col justify-center text-xs" />
        ))}
      </nav>
      <AddClassroomDialog />
      <JoinDialog />
    </div>
  )
}

function Tab({
  to,
  label,
  Icon,
  className,
  iconOnly = false,
}: (typeof tabs)[number] & { className: string; iconOnly?: boolean }) {
  // These pages live under their classroom, so NavLink cannot match them from /roadmap.
  const isOpen = to === `/${useSection()}`
  return (
    <NavLink
      to={to}
      end
      title={iconOnly ? label : undefined}
      aria-label={iconOnly ? label : undefined}
      aria-current={isOpen ? 'page' : undefined}
      className={({ isActive }) =>
        `flex items-center gap-1 rounded-lg ${className} ${
          isActive || isOpen
            ? 'font-medium text-accent-ink md:bg-accent-soft'
            : 'text-muted hover:text-ink md:hover:bg-soft'
        }`
      }
    >
      <Icon size={20} aria-hidden />
      {!iconOnly && label}
    </NavLink>
  )
}

function Sidebar() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1')
  const classrooms = useClassrooms()
  const activeId = useMatch('/classrooms/:id/*')?.params.id
  const active = useClassroom(activeId ?? '')
  const section = useSection() ?? 'roadmap'

  const toggle = () => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '0' : '1')
    setCollapsed(!collapsed)
  }
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <aside
      className={`hidden shrink-0 flex-col gap-6 overflow-y-auto border-r border-line bg-card p-3 md:flex ${collapsed ? 'w-17' : 'w-64'}`}
    >
      <div className="flex items-center justify-between">
        {!collapsed && <span className="pl-2 font-bold">Learning OS</span>}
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
      <nav aria-label="Điều hướng chính" className="space-y-1">
        {[...tabs, settingsTab].map((tab) => (
          <Tab
            key={tab.to}
            {...tab}
            iconOnly={collapsed}
            className={`min-h-11 text-sm ${collapsed ? 'justify-center' : 'gap-3 px-3'}`}
          />
        ))}
      </nav>
      {!collapsed && classrooms && classrooms.length > 0 && (
        <nav aria-label="Chuyển lớp học" className="space-y-1">
          <p className="px-3 text-sm text-muted">Lớp của bạn</p>
          {classrooms.map((c) => (
            <NavLink
              key={c.id}
              to={`/classrooms/${c.id}/${section}`}
              className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-soft ${c.id === activeId ? 'bg-soft font-medium' : ''}`}
            >
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full bg-accent"
                style={{ backgroundColor: c.themeColor }}
              />
              <span className="min-w-0 break-words">{c.title}</span>
            </NavLink>
          ))}
        </nav>
      )}
      {!collapsed && active && (
        <div className="mt-auto px-3 pb-2">
          <SyncStatus view={active} />
        </div>
      )}
    </aside>
  )
}
