import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, FileText, Search, BookOpen, Layers,
  FlaskConical, Microscope, Image, Tags, Settings,
  AlertTriangle, LogOut, ChevronLeft, ChevronRight, Radio
} from 'lucide-react'
import { cn } from '@/lib/utils/cn'
import { useAuth } from '@/hooks/useAuth'
import toast from 'react-hot-toast'

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/articles', label: 'Articles', icon: FileText },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/sources', label: 'Source Library', icon: BookOpen },
  { to: '/ingestion', label: 'Ingestion', icon: FlaskConical },
  { to: '/ocr-lab', label: 'OCR Lab', icon: Microscope },
  { to: '/review', label: 'Review Center', icon: AlertTriangle },
  { to: '/images', label: 'Images', icon: Image },
  { to: '/tags', label: 'Tags & Aliases', icon: Tags },
  { to: '/templates', label: 'Templates', icon: Layers },
  { to: '/settings', label: 'Settings', icon: Settings },
]

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
}

export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const { signOut, profile } = useAuth()
  const navigate = useNavigate()

  async function handleSignOut() {
    try {
      await signOut()
      navigate('/login')
    } catch {
      toast.error('Failed to sign out')
    }
  }

  return (
    <aside className={cn(
      'fixed left-0 top-0 h-full z-40 flex flex-col bg-slate-950 border-r border-slate-800 transition-all duration-200',
      collapsed ? 'w-14' : 'w-56'
    )}>
      {/* Logo */}
      <div className={cn(
        'h-14 flex items-center border-b border-slate-800 shrink-0',
        collapsed ? 'justify-center px-0' : 'px-4 gap-2.5'
      )}>
        <div className="w-7 h-7 rounded-md bg-teal-600 flex items-center justify-center shrink-0">
          <Radio className="w-4 h-4 text-white" />
        </div>
        {!collapsed && (
          <span className="text-white font-semibold text-sm tracking-tight">RadioBro</span>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 py-3 overflow-y-auto">
        <ul className="space-y-0.5 px-2">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                title={collapsed ? label : undefined}
                className={({ isActive }) => cn(
                  'flex items-center rounded-md px-2 py-2 text-sm transition-colors',
                  collapsed ? 'justify-center' : 'gap-2.5',
                  isActive
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* User + toggle */}
      <div className="border-t border-slate-800 p-2 space-y-1 shrink-0">
        {!collapsed && profile && (
          <div className="px-2 py-1.5">
            <p className="text-xs font-medium text-slate-200 truncate">{profile.full_name || profile.email}</p>
            <p className="text-[10px] text-slate-500 truncate">{profile.email}</p>
          </div>
        )}
        <button
          onClick={handleSignOut}
          title="Sign out"
          className={cn(
            'w-full flex items-center rounded-md px-2 py-2 text-sm text-slate-400 hover:text-white hover:bg-slate-800/60 transition-colors',
            collapsed ? 'justify-center' : 'gap-2.5'
          )}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
        <button
          onClick={onToggle}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={cn(
            'w-full flex items-center rounded-md px-2 py-2 text-sm text-slate-500 hover:text-white hover:bg-slate-800/60 transition-colors',
            collapsed ? 'justify-center' : 'gap-2.5'
          )}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          {!collapsed && <span className="text-xs">Collapse</span>}
        </button>
      </div>
    </aside>
  )
}
