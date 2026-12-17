import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Icon from '../components/Icon'
import { useWorkspace } from '../context/useWorkspace'

function formatDate(ts) {
  if (!ts) return ''
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ts))
}

export default function ConversationsPage() {
  const {
    conversations,
    documents,
    activeConversationId,
    setActiveConversationId,
    createConversation,
    deleteConversation,
  } = useWorkspace()

  const [query, setQuery] = useState('')
  const navigate = useNavigate()

  const trimmed = query.trim().toLowerCase()
  const filtered = trimmed
    ? conversations.filter(
        (c) =>
          c.title.toLowerCase().includes(trimmed) ||
          c.messages.some((m) => m.content.toLowerCase().includes(trimmed)),
      )
    : conversations

  function handleNewConversation() {
    const id = createConversation()
    navigate(`/chat?conversation=${encodeURIComponent(id)}`)
  }

  function handleOpen(id) {
    setActiveConversationId(id)
    navigate(`/chat?conversation=${encodeURIComponent(id)}`)
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/15 dark:text-indigo-300">
            <Icon name="messages" size={19} />
          </span>
          <div>
            <h1 className="m-0 text-xl font-bold tracking-tight text-[#11131c] sm:text-3xl dark:text-white">
              Conversations
            </h1>
            <p className="mb-0 mt-0.5 text-xs text-[#52586b] sm:mt-1 sm:text-sm dark:text-slate-400">
              Browse your chat threads, check private PDF locks, or start a new
              conversation.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleNewConversation}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#4338ca] px-4 text-[13px] font-semibold text-white transition hover:bg-[#3730a3] dark:bg-indigo-600 dark:hover:bg-indigo-500"
        >
          <Icon name="plus" size={16} />
          <span>New conversation</span>
        </button>
      </div>

      <div className="relative max-w-sm">
        <Icon
          name="search"
          size={15}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search conversations..."
          className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm text-[#11131c] focus:border-[#4338ca] focus:outline-none dark:border-slate-700 dark:bg-[#111420] dark:text-white"
        />
      </div>

      {!filtered.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-12 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#111420] dark:text-slate-400">
          <span className="mx-auto mb-3 grid size-11 place-items-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <Icon name="messages" size={20} />
          </span>
          <p className="m-0">
            {conversations.length
              ? `No conversations match "${query.trim()}".`
              : 'No conversations yet. Send a message in Chat to save a conversation.'}
          </p>
        </div>
      ) : (
        <div className="grid min-w-0 gap-3.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
          {filtered.map((conv) => {
            const isActive = conv.id === activeConversationId
            const lastMsg = conv.messages[conv.messages.length - 1]
            const privateCount = documents.filter(
              (d) =>
                d.accessScope === 'conversation' && d.conversationId === conv.id,
            ).length

            return (
              <article
                key={conv.id}
                className={`group flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-white p-4 shadow-2xs transition hover:border-indigo-300 sm:p-5 dark:bg-[#111420] dark:hover:border-indigo-500/50 ${
                  isActive
                    ? 'border-[#4338ca] ring-1 ring-[#4338ca]/20 dark:border-indigo-400'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpen(conv.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-lg transition-colors ${
                        isActive
                          ? 'bg-[#4338ca] text-white dark:bg-indigo-600'
                          : 'bg-indigo-50 text-[#4338ca] group-hover:bg-[#4338ca] group-hover:text-white dark:bg-indigo-500/15 dark:text-indigo-300 dark:group-hover:bg-indigo-600 dark:group-hover:text-white'
                      }`}
                    >
                      <Icon name="chat" size={14} />
                    </span>
                    <h2 className="m-0 truncate text-base font-bold text-[#11131c] dark:text-white">
                      {conv.title}
                    </h2>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteConversation(conv.id)}
                    aria-label={`Delete ${conv.title}`}
                    className="grid size-7 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 dark:hover:bg-rose-500/15"
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>

                <p className="mb-0 mt-2 line-clamp-2 flex-1 break-words text-xs leading-relaxed text-[#52586b] dark:text-slate-400">
                  {lastMsg
                    ? lastMsg.content
                    : 'No messages yet — open to start asking questions.'}
                </p>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <div className="flex items-center gap-1.5">
                    <Icon name="messages" size={12} className="text-slate-400" />
                    <span>
                      {conv.messages.length}{' '}
                      {conv.messages.length === 1 ? 'msg' : 'msgs'}
                    </span>
                    <span>·</span>
                    <span>{formatDate(conv.updatedAt)}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {privateCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                        <Icon name="lock" size={10} />
                        {privateCount}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpen(conv.id)}
                      className="inline-flex items-center gap-1 font-semibold text-[#4338ca] hover:underline dark:text-indigo-400"
                    >
                      <span>Open</span>
                      <Icon name="arrowRight" size={12} />
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}

