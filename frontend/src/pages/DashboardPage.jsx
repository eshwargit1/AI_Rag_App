import { Link, useNavigate } from 'react-router-dom'
import Icon from '../components/Icon'
import { useWorkspace } from '../context/useWorkspace'

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function DashboardPage() {
  const {
    documents,
    conversations,
    setActiveConversationId,
    createConversation,
  } = useWorkspace()
  const navigate = useNavigate()

  const privateDocs = documents.filter((d) => d.accessScope === 'conversation')
  const sharedDocs = documents.filter((d) => d.accessScope === 'all')

  const stats = [
    {
      label: 'Total PDFs',
      value: documents.length,
      icon: 'file',
      tint: 'bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/15 dark:text-indigo-300',
    },
    {
      label: 'Private (1 chat)',
      value: privateDocs.length,
      icon: 'lock',
      tint: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    },
    {
      label: 'Shared (All chats)',
      value: sharedDocs.length,
      icon: 'globe',
      tint: 'bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300',
    },
    {
      label: 'Conversations',
      value: conversations.length,
      icon: 'chat',
      tint: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    },
  ]

  function handleNewChat() {
    createConversation()
    navigate('/chat')
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-4 sm:space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end sm:gap-4">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-indigo-50 text-[#4338ca] sm:size-10 dark:bg-indigo-500/15 dark:text-indigo-300">
            <Icon name="dashboard" size={18} />
          </span>
          <div>
            <h1 className="m-0 text-xl font-bold tracking-tight text-[#11131c] sm:text-3xl dark:text-white">
              Workspace dashboard
            </h1>
            <p className="mb-0 mt-0.5 text-xs text-[#52586b] sm:mt-1 sm:text-sm dark:text-slate-400">
              Overview of your uploaded PDFs, access scopes, and recent chats.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Link
            to="/upload"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-[#11131c] no-underline transition hover:bg-slate-50 sm:h-10 sm:gap-2 sm:px-4 sm:text-[13px] dark:border-slate-700/80 dark:bg-[#111420] dark:text-slate-100"
          >
            <Icon name="upload" size={14} />
            <span>Upload PDFs</span>
          </Link>
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#4338ca] px-3 text-xs font-semibold text-white transition hover:bg-[#3730a3] sm:h-10 sm:gap-2 sm:px-4 sm:text-[13px] dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            <Icon name="plus" size={14} />
            <span>New chat</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <section className="grid min-w-0 grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="flex min-w-0 items-center gap-2.5 overflow-hidden rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs transition-colors hover:border-slate-300 sm:gap-3.5 sm:rounded-2xl sm:p-4 dark:border-slate-800 dark:bg-[#111420] dark:hover:border-slate-700"
          >
            <span
              className={`grid size-8 shrink-0 place-items-center rounded-lg sm:size-10 sm:rounded-xl ${stat.tint}`}
            >
              <Icon name={stat.icon} size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="m-0 truncate text-[11px] font-medium text-slate-500 sm:text-xs dark:text-slate-400">
                {stat.label}
              </p>
              <p className="font-display mb-0 mt-0.5 text-lg font-bold leading-tight text-[#11131c] tabular-nums sm:text-xl dark:text-white">
                {stat.value}
              </p>
            </div>
          </div>
        ))}
      </section>

      {/* Recent PDFs & Recent Conversations */}
      <div className="grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-2">
        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-[#111420]">
          <div className="mb-3 flex items-center justify-between gap-2 sm:mb-4">
            <h2 className="m-0 flex min-w-0 items-center gap-2 text-sm font-bold text-[#11131c] sm:text-base dark:text-white">
              <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/15 dark:text-indigo-300">
                <Icon name="file" size={13} />
              </span>
              <span className="truncate">Recent PDFs</span>
            </h2>
            <Link
              to="/library"
              className="shrink-0 text-xs font-semibold text-[#4338ca] no-underline hover:underline dark:text-indigo-400"
            >
              View library
            </Link>
          </div>

          {!documents.length ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center sm:p-6 dark:border-slate-800">
              <p className="m-0 text-xs font-medium text-slate-600 sm:text-sm dark:text-slate-300">
                No PDFs uploaded yet
              </p>
              <Link
                to="/upload"
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#4338ca] no-underline sm:mt-2 dark:text-indigo-400"
              >
                <span>Go to PDF Upload</span>
                <Icon name="arrowRight" size={13} />
              </Link>
            </div>
          ) : (
            <ul className="m-0 min-w-0 divide-y divide-slate-100 p-0 list-none dark:divide-slate-800">
              {documents.slice(0, 5).map((doc) => {
                const isPrivate = doc.accessScope === 'conversation'
                return (
                  <li
                    key={doc.id}
                    className="flex min-w-0 items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0 sm:gap-3 sm:py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <Icon name="file" size={13} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="m-0 truncate text-xs font-medium text-[#11131c] sm:text-sm dark:text-slate-100">
                          {doc.name}
                        </p>
                        <p className="m-0 truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                          {formatSize(doc.size)}
                          {doc.pages ? ` · ${doc.pages} pages` : ''}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold sm:text-[11px] ${
                        isPrivate
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                          : 'bg-indigo-50 text-[#3730a3] dark:bg-indigo-500/15 dark:text-indigo-300'
                      }`}
                    >
                      <Icon name={isPrivate ? 'lock' : 'globe'} size={10} />
                      <span>{isPrivate ? 'Private' : 'Shared'}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs sm:rounded-2xl sm:p-5 dark:border-slate-800 dark:bg-[#111420]">
          <div className="mb-3 flex items-center justify-between gap-2 sm:mb-4">
            <h2 className="m-0 flex min-w-0 items-center gap-2 text-sm font-bold text-[#11131c] sm:text-base dark:text-white">
              <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                <Icon name="messages" size={13} />
              </span>
              <span className="truncate">Conversations</span>
            </h2>
            <Link
              to="/conversations"
              className="shrink-0 text-xs font-semibold text-[#4338ca] no-underline hover:underline dark:text-indigo-400"
            >
              View all
            </Link>
          </div>

          {!conversations.length ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center sm:p-6 dark:border-slate-800">
              <p className="m-0 text-xs font-medium text-slate-600 sm:text-sm dark:text-slate-300">
                No conversations yet
              </p>
              <Link
                to="/chat"
                className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#4338ca] no-underline sm:mt-2 dark:text-indigo-400"
              >
                <span>Start a chat</span>
                <Icon name="arrowRight" size={13} />
              </Link>
            </div>
          ) : (
            <ul className="m-0 min-w-0 divide-y divide-slate-100 p-0 list-none dark:divide-slate-800">
              {conversations.slice(0, 5).map((conv) => (
                <li
                  key={conv.id}
                  className="min-w-0 py-1.5 first:pt-0 last:pb-0 sm:py-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveConversationId(conv.id)
                      navigate('/chat')
                    }}
                    className="flex w-full min-w-0 items-center justify-between gap-2.5 overflow-hidden rounded-xl px-1.5 py-1.5 text-left transition hover:bg-slate-50 sm:gap-3 sm:px-2 sm:py-2 dark:hover:bg-white/[0.04]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <Icon name="chat" size={13} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="m-0 truncate text-xs font-medium text-[#11131c] sm:text-sm dark:text-slate-100">
                          {conv.title}
                        </p>
                        <p className="m-0 truncate text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
                          {conv.messages.length}{' '}
                          {conv.messages.length === 1 ? 'message' : 'messages'}
                        </p>
                      </div>
                    </div>
                    <Icon
                      name="arrowRight"
                      size={14}
                      className="shrink-0 text-slate-400"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
