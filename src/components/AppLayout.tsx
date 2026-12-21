import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Briefcase,
  Calendar,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  UserCog,
  Users,
  X,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { businessName } from '../lib/supabase'
import { dateLabel, initials, todayInput } from '../lib/format'
import { getBrandLogo } from '../lib/brand'
import { useCollection } from '../lib/useCollection'

interface SyncRun {
  id: string
  status: string
  clients_upserted: number | null
}

const lastSeenClientSyncKey = 'essence-last-seen-client-sync'

const navItems = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/clients', label: 'Clients', icon: Users },
  { to: '/services', label: 'Services', icon: Sparkles },
  { to: '/jobs', label: 'Jobs', icon: Briefcase },
  { to: '/expenses', label: 'Expenses', icon: CreditCard },
  { to: '/staff', label: 'Staff', icon: UserCog },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [logo, setLogo] = useState(getBrandLogo)
  const { user, signOut } = useAuth()
  const syncRuns = useCollection<SyncRun>('sync_runs', 'ran_at')
  const latestSync = syncRuns.items[0]
  const [seenClientSyncId, setSeenClientSyncId] = useState(() => window.localStorage.getItem(lastSeenClientSyncKey))
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const updateLogo = () => setLogo(getBrandLogo())
    window.addEventListener('brand-logo-updated', updateLogo)
    return () => window.removeEventListener('brand-logo-updated', updateLogo)
  }, [])

  useEffect(() => {
    setSidebarOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const refreshSyncRuns = () => void syncRuns.refresh()
    window.addEventListener('google-sheet-synced', refreshSyncRuns)
    return () => window.removeEventListener('google-sheet-synced', refreshSyncRuns)
  }, [syncRuns.refresh])

  const currentLabel =
    navItems.find((item) => location.pathname.startsWith(item.to))?.label ?? 'Overview'
  const clientSyncCount = latestSync?.status === 'success' && latestSync.id !== seenClientSyncId
    ? Number(latestSync.clients_upserted) || 0
    : 0

  const markClientSyncSeen = () => {
    if (!latestSync) return
    window.localStorage.setItem(lastSeenClientSyncKey, latestSync.id)
    setSeenClientSyncId(latestSync.id)
  }

  const logout = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <img src={logo} alt="Essence Cleaning Services logo" />
          <div>
            <strong>Essence</strong>
            <span>Cleaning Services</span>
          </div>
          <button
            className="icon-button sidebar-close"
            type="button"
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <p className="sidebar-label">Workspace</p>
        <nav className="sidebar-nav">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}
              onClick={to === '/clients' ? markClientSyncSeen : undefined}
            >
              <Icon size={19} />
              <span className="nav-item-label">{label}</span>
              {to === '/clients' && clientSyncCount > 0 && (
                <span className="nav-notification" title={`${clientSyncCount} clients synced`} aria-label={`${clientSyncCount} clients synced`}>
                  {clientSyncCount > 99 ? '99+' : clientSyncCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <Sparkles size={17} />
            <p>Clean records, clear profits.</p>
          </div>
          <p className="sidebar-business">{businessName}</p>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              type="button"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={20} />
            </button>
            <div>
              <p className="topbar-eyebrow">{businessName}</p>
              <h1>{currentLabel}</h1>
            </div>
          </div>

          <div className="topbar-right">
            <div className="topbar-date">
              <Calendar size={16} />
              <span>{dateLabel(todayInput())}</span>
            </div>
            <div className="admin-chip">
              <span className="avatar">{initials(user?.email ?? 'AD')}</span>
            </div>
            <button className="button button-ghost button-sm" type="button" onClick={() => void logout()}>
              <LogOut size={16} />
              <span>Log out</span>
            </button>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
