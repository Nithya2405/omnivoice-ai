import * as React from 'react'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  Activity,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PhoneCall,
  Radio,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react'
import type { UserSession } from '~/lib/types'
import { cn } from '~/lib/utils'
import { logoutFn } from '~/server/functions'
import { Badge } from './ui'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/live', label: 'Live Console', icon: Radio },
  { to: '/scenarios', label: 'Scenarios', icon: FlaskConical },
  { to: '/calls', label: 'Calls', icon: PhoneCall },
  { to: '/leads', label: 'Leads', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const

export function AppShell({
  user,
  businessName = 'Skyline Realty',
  children,
}: {
  user: UserSession
  businessName?: string
  children: React.ReactNode
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const [dark, setDark] = React.useState(false)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const navigate = useNavigate()

  React.useEffect(() => {
    const saved = localStorage.getItem('omnivoice-theme')
    if (saved === 'dark') {
      document.documentElement.classList.add('dark')
      setDark(true)
    }
  }, [])

  const toggleTheme = () => {
    const next = !dark
    setDark(next)
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('omnivoice-theme', next ? 'dark' : 'light')
  }

  const handleLogout = async () => {
    await logoutFn()
    await navigate({ to: '/login' })
  }

  const SidebarContent = () => (
    <div className="flex h-full flex-col justify-between bg-[var(--color-sidebar)] text-[var(--color-sidebar-foreground)] p-4">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-2 pt-1">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#06B6D4] text-white shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="font-heading text-sm font-bold tracking-tight text-white">
                OmniVoice AI
              </div>
              <div className="text-[11px] text-teal-200/80">{businessName}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1 text-teal-200 hover:bg-white/10 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const active =
              item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)
            const Icon = item.icon
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-[#06B6D4] text-white shadow-xs'
                    : 'text-teal-100/80 hover:bg-white/10 hover:text-white',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-white/10 pt-4">
        <button
          type="button"
          onClick={toggleTheme}
          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-teal-100/90 hover:bg-white/10 cursor-pointer"
        >
          <span>{dark ? 'Light mode' : 'Dark mode'}</span>
          {dark ? <Sun className="h-4 w-4 text-[#22D3EE]" /> : <Moon className="h-4 w-4 text-[#22D3EE]" />}
        </button>

        <div className="rounded-xl bg-white/5 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-white">{user.name}</div>
              <div className="truncate text-[11px] text-teal-200/75">{user.email}</div>
            </div>
            <Badge className="shrink-0 bg-[#22D3EE]/20 text-[#22D3EE] border-[#22D3EE]/30 uppercase text-[10px]">
              {user.role}
            </Badge>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 py-1.5 text-xs font-medium text-teal-100 hover:bg-white/10 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[var(--color-background)] text-[var(--color-foreground)] lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-sidebar)] px-4 py-3 text-white lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#06B6D4]">
            <Activity className="h-4 w-4 text-white" />
          </div>
          <span className="font-heading text-sm font-bold">OmniVoice AI</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="rounded-lg p-1.5 hover:bg-white/10"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile Sheet Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>
    </div>
  )
}
