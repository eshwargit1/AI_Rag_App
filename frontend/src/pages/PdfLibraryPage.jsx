import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getDocumentFileUrl } from '../api'
import Icon from '../components/Icon'
import { useWorkspace } from '../context/useWorkspace'

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function PdfLibraryPage() {
  const {
    documents,
    conversations,
    previewUrls,
    notice,
    dismissNotice,
    retryIndexDocument,
    toggleDocumentScope,
    removeDocument,
    clearDocuments,
    setActiveConversationId,
  } = useWorkspace()

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('everything')
  const navigate = useNavigate()

  const filtered = documents.filter((doc) => {
    const matchName =
      !query.trim() ||
      doc.name.toLowerCase().includes(query.trim().toLowerCase())
    const matchScope = filter === 'everything' || doc.accessScope === filter
    return matchName && matchScope
  })

  function getConversationName(id) {
    return conversations.find((c) => c.id === id)?.title ?? 'Selected chat'
  }

  function openDocumentInChat(doc) {
    if (doc.accessScope === 'conversation' && doc.conversationId) {
      setActiveConversationId(doc.conversationId)
      navigate(`/chat?conversation=${encodeURIComponent(doc.conversationId)}`)
      return
    }
    navigate('/chat')
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/15 dark:text-indigo-300">
            <Icon name="layers" size={19} />
          </span>
          <div>
            <h1 className="m-0 text-xl font-bold tracking-tight text-[#11131c] sm:text-3xl dark:text-white">
              PDF Library
            </h1>
            <p className="mb-0 mt-0.5 text-xs text-[#52586b] sm:mt-1 sm:text-sm dark:text-slate-400">
              Preview first pages, filter by privacy scope, and open any PDF in
              chat.
            </p>
          </div>
        </div>

        <Link
          to="/upload"
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#4338ca] px-4 text-[13px] font-semibold text-white no-underline transition hover:bg-[#3730a3] dark:bg-indigo-600 dark:hover:bg-indigo-500"
        >
          <Icon name="upload" size={15} />
          <span>Upload PDFs</span>
        </Link>
      </div>

      {notice?.message && (
        <div
          role="status"
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[13px] font-medium ${
            notice.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200'
              : notice.tone === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                : 'border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <Icon
              name={
                notice.tone === 'success'
                  ? 'check'
                  : notice.tone === 'warning'
                    ? 'alert'
                    : 'sparkles'
              }
              size={15}
            />
            <span>{notice.message}</span>
          </div>
          <button
            type="button"
            onClick={dismissNotice}
            aria-label="Dismiss"
            className="rounded-lg p-1 opacity-70 hover:opacity-100"
          >
            <Icon name="close" size={15} />
          </button>
        </div>
      )}

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex w-fit rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-medium dark:border-slate-700 dark:bg-[#111420]">
          {[
            { id: 'everything', label: `All (${documents.length})` },
            {
              id: 'conversation',
              label: `Private (${documents.filter((d) => d.accessScope === 'conversation').length})`,
            },
            {
              id: 'all',
              label: `Shared (${documents.filter((d) => d.accessScope === 'all').length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 transition ${
                filter === tab.id
                  ? 'bg-slate-900 text-white dark:bg-indigo-600'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Icon
              name="search"
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search PDFs..."
              className="h-9 rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-[#11131c] focus:border-[#4338ca] focus:outline-none dark:border-slate-700 dark:bg-[#111420] dark:text-white"
            />
          </div>

          {documents.length > 1 && (
            <button
              type="button"
              onClick={clearDocuments}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-[#111420] dark:text-slate-300"
            >
              <Icon name="trash" size={13} />
              <span>Clear all</span>
            </button>
          )}
        </div>
      </div>

      {!filtered.length ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-12 text-center dark:border-slate-800 dark:bg-[#111420]">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
            <Icon name="file" size={22} />
          </span>
          <p className="m-0 text-sm font-semibold text-[#11131c] dark:text-white">
            {documents.length ? 'No matching PDFs' : 'Your PDF library is empty'}
          </p>
          <p className="mb-0 mt-1 text-xs text-slate-500 dark:text-slate-400">
            {documents.length
              ? 'Try changing your search or filter.'
              : 'Upload PDFs to see their first-page cards here.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {filtered.map((doc) => {
            const isPrivate = doc.accessScope === 'conversation'
            const liveUrl =
              previewUrls[doc.id] ??
              (doc.hasFile ? getDocumentFileUrl(doc.id) : null)

            return (
              <article
                key={doc.id}
                className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111420]"
              >
                {/* First Page Preview Frame */}
                <div className="relative h-40 w-full overflow-hidden border-b border-slate-200/80 bg-slate-100 dark:border-slate-800 dark:bg-[#0b0e17]">
                  {doc.thumbnail ? (
                    <img
                      src={doc.thumbnail}
                      alt={`${doc.name} first page preview`}
                      className="h-full w-full object-cover object-top"
                    />
                  ) : liveUrl ? (
                    <iframe
                      title={`${doc.name} page 1`}
                      src={`${liveUrl}#page=1&toolbar=0&navpanes=0&scrollbar=0&view=FitH`}
                      scrolling="no"
                      className="pointer-events-none h-[calc(100%+20px)] w-[calc(100%+20px)] overflow-hidden border-0 bg-white"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center p-4">
                      <div className="flex h-full w-24 flex-col justify-between rounded-md border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-[#161a29]">
                        <div className="space-y-1">
                          <div className="h-1.5 w-7 rounded bg-rose-500/80" />
                          <div className="h-1.5 w-full rounded bg-slate-200 dark:bg-slate-700" />
                          <div className="h-1 w-4/5 rounded bg-slate-100 dark:bg-slate-800" />
                          <div className="h-1 w-5/6 rounded bg-slate-100 dark:bg-slate-800" />
                          <div className="h-1 w-2/3 rounded bg-slate-100 dark:bg-slate-800" />
                        </div>
                        <span className="font-mono text-[9px] font-semibold text-slate-400">
                          PAGE 1
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Top Overlay Controls */}
                  <button
                    type="button"
                    onClick={() => toggleDocumentScope(doc.id)}
                    title="Click to switch access scope"
                    className={`absolute left-2 top-2 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold backdrop-blur-xs ${
                      isPrivate
                        ? 'border-amber-200 bg-amber-50/95 text-amber-800 dark:border-amber-500/40 dark:bg-[#141722]/90 dark:text-amber-300'
                        : 'border-indigo-200 bg-indigo-50/95 text-[#3730a3] dark:border-indigo-500/40 dark:bg-[#141722]/90 dark:text-indigo-300'
                    }`}
                  >
                    <Icon name={isPrivate ? 'lock' : 'globe'} size={9} />
                    <span>{isPrivate ? 'Private' : 'Shared'}</span>
                  </button>

                  <button
                    type="button"
                    aria-label={`Remove ${doc.name}`}
                    onClick={() => removeDocument(doc.id)}
                    className="absolute right-2 top-2 grid size-6 place-items-center rounded-full border border-slate-200 bg-white/95 text-slate-500 transition-opacity hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 dark:border-slate-700 dark:bg-[#141722]/90 dark:text-slate-300"
                  >
                    <Icon name="trash" size={11} />
                  </button>

                  {doc.pages && (
                    <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-xs">
                      {doc.pages}p
                    </span>
                  )}
                </div>

                {/* Card Body */}
                <div className="flex flex-1 flex-col p-3">
                  <h2
                    className="m-0 truncate text-[13px] font-semibold text-[#11131c] dark:text-white"
                    title={doc.name}
                  >
                    {doc.name}
                  </h2>

                  <p className="mb-0 mt-0.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono">{formatSize(doc.size)}</span>
                    {doc.status === 'indexing' && (
                      <span className="inline-flex items-center gap-1 text-[#4338ca] dark:text-indigo-400">
                        ·{' '}
                        <Icon
                          name="loader"
                          size={10}
                          className="animate-spin"
                        />{' '}
                        Indexing...
                      </span>
                    )}
                    {doc.status === 'error' && (
                      <span
                        className="text-rose-600 dark:text-rose-400"
                        title={doc.error ?? ''}
                      >
                        · Not indexed
                      </span>
                    )}
                  </p>

                  {isPrivate && doc.conversationId && (
                    <p className="mb-0 mt-0.5 truncate text-[11px] text-amber-700 dark:text-amber-300">
                      {getConversationName(doc.conversationId)}
                    </p>
                  )}

                  <div className="mt-auto flex items-center gap-1.5 pt-2.5">
                    <button
                      type="button"
                      onClick={() => openDocumentInChat(doc)}
                      className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-[#11131c] hover:border-[#4338ca] hover:bg-[#4338ca] hover:text-white dark:border-slate-700 dark:bg-[#161a29] dark:text-slate-100 dark:hover:border-indigo-500 dark:hover:bg-indigo-600"
                    >
                      <span>Open</span>
                      <Icon name="arrowRight" size={11} />
                    </button>

                    {doc.status === 'error' && (
                      <button
                        type="button"
                        onClick={() => retryIndexDocument(doc.id)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                      >
                        <Icon name="refresh" size={11} />
                        <span>Retry</span>
                      </button>
                    )}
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
