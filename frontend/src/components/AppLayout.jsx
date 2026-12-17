import { useEffect, useState } from 'react'
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import appIcon from '../assets/app-icon.png'
import { useWorkspace } from '../context/useWorkspace'
import Icon from './Icon'

const PAGE_LABELS = {
  '/dashboard': 'Dashboard',
  '/upload': 'PDF Upload',
  '/chat': 'Chat',
  '/conversations': 'Conversations',
  '/library': 'PDF Library',
}

export default function AppLayout() {
  const {
    theme,
    toggleTheme,
    currentUser,
    isWorkspaceLoading,
    logoutAccount,
    documents,
    conversations,
    startFreshConversation,
  } = useWorkspace()

  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false)
  const pageTitle = PAGE_LABELS[pathname] ?? 'Workspace'
  const isChatRoute = pathname === '/chat'

  useEffect(() => {
    if (!confirmLogoutOpen) return
    function onKeyDown(event) {
      if (event.key === 'Escape') setConfirmLogoutOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmLogoutOpen])

  function handleLogout() {
    setConfirmLogoutOpen(true)
  }

  function confirmLogout() {
    setConfirmLogoutOpen(false)
    logoutAccount()
    navigate('/')
  }

  function handleOpenNewChat(event) {
    event.preventDefault()
    startFreshConversation()
    navigate('/chat')
  }

  if (isWorkspaceLoading) {
    return (
      <div
        role="status"
        aria-live="polite"
        aria-label="Loading workspace data"
        className="studio-grid-bg flex h-dvh w-full items-center justify-center bg-[#f8f9fc] p-6 text-[#11131c] dark:bg-[#090b10] dark:text-slate-100"
      >
        <div className="w-full max-w-sm rounded-2xl border border-slate-200/90 bg-white/95 p-7 text-center shadow-2xl backdrop-blur-md dark:border-slate-800 dark:bg-[#111420]/95">
          <div className="relative mx-auto grid size-16 place-items-center">
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-spin rounded-2xl border-2 border-indigo-200/80 border-t-[#4338ca] dark:border-indigo-500/20 dark:border-t-indigo-400"
            />
            <img
              src={appIcon}
              alt=""
              className="size-12 rounded-xl object-cover shadow-md"
            />
          </div>

          <h2 className="font-display m-0 mt-5 text-lg font-bold tracking-tight text-[#11131c] dark:text-white">
            {currentUser?.name
              ? `Welcome back, ${currentUser.name}`
              : 'Loading your workspace'}
          </h2>
          <p className="mb-0 mt-1 text-xs leading-relaxed text-[#52586b] dark:text-slate-400">
            Fetching your PDFs and chat history from the database...
          </p>

          <div className="mt-5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="animate-loading-slide h-full w-2/5 rounded-full bg-gradient-to-r from-[#4f46e5] via-[#6366f1] to-[#0d9488]" />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
              <Icon name="check" size={11} />
              <span>Account verified</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-[#3730a3] dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Icon name="loader" size={11} className="animate-spin" />
              <span>Syncing workspace</span>
            </span>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#f8f9fc] text-[#11131c] dark:bg-[#090b10] dark:text-slate-100">
      {/* Static Left Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-white/[0.06] bg-[#0f111a] px-4 py-5 text-slate-300 md:flex">
        <Link
          to="/"
          className="font-display mb-8 inline-flex items-center gap-2.5 px-2 text-[15px] font-bold tracking-tight text-white no-underline"
        >
          <img
            src={appIcon}
            alt=""
            className="size-8 shrink-0 rounded-xl object-cover shadow-2xs"
          />
          <span className="truncate">PDFture.chat AI</span>
        </Link>

        <p className="mb-2 px-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
          Menu
        </p>
        <nav aria-label="Main navigation" className="flex flex-1 flex-col gap-1">
          <NavLink
            to="/dashboard"
            className={({ isActive }) =>
              `flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium no-underline transition ${
                isActive
                  ? 'bg-white/10 text-white'
                  : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
              }`
            }
          >
            <Icon name="dashboard" size={17} />
            <span>Dashboard</span>
          </NavLink>

          <NavLink
            to="/upload"
            className={({ isActive }) =>
              `flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium no-underline transition ${
                isActive
                  ? 'bg-white/10 text-white'
                  : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
              }`
            }
          >
            <Icon name="upload" size={17} />
            <span>PDF Upload</span>
          </NavLink>

          <NavLink
            to="/chat"
            onClick={handleOpenNewChat}
            className={({ isActive }) =>
              `flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium no-underline transition ${
                isActive
                  ? 'bg-white/10 text-white'
                  : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
              }`
            }
          >
            <Icon name="chat" size={17} />
            <span>Chat</span>
          </NavLink>

          <NavLink
            to="/conversations"
            className={({ isActive }) =>
              `flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium no-underline transition ${
                isActive
                  ? 'bg-white/10 text-white'
                  : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
              }`
            }
          >
            <Icon name="messages" size={17} />
            <span className="flex-1">Conversations</span>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
              {conversations.length}
            </span>
          </NavLink>

          <NavLink
            to="/library"
            className={({ isActive }) =>
              `flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] font-medium no-underline transition ${
                isActive
                  ? 'bg-white/10 text-white'
                  : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
              }`
            }
          >
            <Icon name="layers" size={17} />
            <span className="flex-1">PDF Library</span>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
              {documents.length}
            </span>
          </NavLink>
        </nav>

        <div className="space-y-2.5">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Icon name="lock" size={14} className="text-amber-300" />
              <span>Scoped PDF privacy</span>
            </div>
            <p className="mb-0 mt-1.5 text-xs leading-relaxed text-slate-400">
              Keep sensitive files locked to one chat or share across your studio.
            </p>
          </div>

          {currentUser && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-indigo-500/20 text-indigo-300">
                  <Icon name="user" size={14} />
                </span>
                <div className="min-w-0">
                  <p className="m-0 truncate text-xs font-semibold text-white">
                    {currentUser.name}
                  </p>
                  <p className="m-0 truncate text-[10px] text-slate-400">
                    {currentUser.email}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <Icon name="logout" size={14} />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 dark:border-slate-800 dark:bg-[#111420]">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="font-display inline-flex min-w-0 items-center gap-2 text-sm font-bold text-[#11131c] no-underline sm:text-base md:hidden dark:text-white"
            >
              <img
                src={appIcon}
                alt=""
                className="size-7 shrink-0 rounded-lg object-cover shadow-2xs"
              />
              <span className="truncate">PDFture.chat AI</span>
            </Link>
            <span className="hidden text-sm font-semibold text-[#11131c] md:inline dark:text-white">
              {pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                theme === 'dark'
                  ? 'Switch to light theme'
                  : 'Switch to dark theme'
              }
              title={
                theme === 'dark'
                  ? 'Switch to light theme'
                  : 'Switch to dark theme'
              }
              className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#161a29] dark:text-slate-200 dark:hover:bg-[#1e2336]"
            >
              <Icon
                name="contrast"
                size={16}
                className={`transition-transform duration-300 ${
                  theme === 'dark' ? 'rotate-180 text-indigo-400' : ''
                }`}
              />
            </button>

            {!isChatRoute && (
              <Link
                to="/chat"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#4338ca] px-3 text-xs font-semibold text-white no-underline transition hover:bg-[#3730a3] dark:bg-indigo-600 dark:hover:bg-indigo-500"
              >
                <Icon name="chat" size={14} />
                <span>Open chat</span>
              </Link>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-rose-600 md:hidden dark:border-slate-700/80 dark:bg-[#161a29] dark:text-slate-300"
            >
              <Icon name="logout" size={15} />
            </button>
          </div>
        </header>

        <main
          className={`min-h-0 flex-1 ${
            isChatRoute
              ? 'flex flex-col overflow-hidden pb-16 md:pb-0'
              : 'overflow-x-hidden overflow-y-auto px-3.5 pb-24 pt-5 sm:px-6 sm:pt-6 lg:px-8 md:pb-10 custom-scrollbar'
          }`}
        >
          <div
            key={pathname}
            className={`page-transition ${
              isChatRoute ? 'flex min-h-0 flex-1 flex-col overflow-hidden' : ''
            }`}
          >
            <Outlet />
          </div>
        </main>
      </div>

      {/* Static Mobile Bottom Nav */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/95 px-1 py-1.5 backdrop-blur-md md:hidden dark:border-slate-800 dark:bg-[#111420]/95"
      >
        {[
          { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
          { to: '/upload', label: 'Upload', icon: 'upload' },
          { to: '/chat', label: 'Chat', icon: 'chat' },
          { to: '/conversations', label: 'Chats', icon: 'messages' },
          { to: '/library', label: 'Library', icon: 'layers' },
        ].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={item.to === '/chat' ? handleOpenNewChat : undefined}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] font-medium no-underline ${
                isActive
                  ? 'text-[#4338ca] dark:text-indigo-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`
            }
          >
            <Icon name={item.icon} size={16} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      {confirmLogoutOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="logout-confirm-title"
          onClick={() => setConfirmLogoutOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#141722]"
          >
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                <Icon name="logout" size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <h2
                  id="logout-confirm-title"
                  className="m-0 text-sm font-semibold text-[#11131c] dark:text-white"
                >
                  Sign out?
                </h2>
                <p className="mb-0 mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {currentUser?.email ? (
                    <>
                      You are signed in as{' '}
                      <strong className="font-medium text-[#11131c] dark:text-slate-200">
                        {currentUser.email}
                      </strong>
                      . Sign out of this workspace?
                    </>
                  ) : (
                    'Are you sure you want to sign out of this workspace?'
                  )}
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmLogoutOpen(false)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-transparent dark:text-slate-300 dark:hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmLogout}
                className="h-8 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
