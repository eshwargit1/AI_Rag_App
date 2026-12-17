import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { useWorkspace } from '../context/useWorkspace'

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function PdfUploadPage() {
  const { documents, notice, dismissNotice, stageUpload, retryIndexDocument } =
    useWorkspace()

  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef(null)

  const recentUploads = [...documents].reverse().slice(0, 5)

  function handleFileChange(event) {
    if (event.target.files?.length) stageUpload(event.target.files)
    event.target.value = ''
  }

  function handleDrop(event) {
    event.preventDefault()
    setIsDragging(false)
    if (event.dataTransfer.files?.length) stageUpload(event.dataTransfer.files)
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/15 dark:text-indigo-300">
            <Icon name="upload" size={19} />
          </span>
          <div>
            <h1 className="m-0 text-xl font-bold tracking-tight text-[#11131c] sm:text-3xl dark:text-white">
              PDF Upload
            </h1>
            <p className="mb-0 mt-0.5 text-xs text-[#52586b] sm:mt-1 sm:text-sm dark:text-slate-400">
              Upload PDF documents and assign conversation-level or shared access.
            </p>
          </div>
        </div>

        <Link
          to="/library"
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-[13px] font-semibold text-[#11131c] no-underline transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111420] dark:text-slate-100"
        >
          <Icon name="layers" size={15} />
          <span>View PDF Library ({documents.length})</span>
        </Link>
      </div>

      {/* Dropzone */}
      <section
        aria-label="Upload PDF documents"
        onDragEnter={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false)
        }}
        onDrop={handleDrop}
        className={`group rounded-2xl border-2 border-dashed p-8 text-center transition sm:p-10 ${
          isDragging
            ? 'border-[#4338ca] bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-500/10'
            : 'border-slate-300 bg-white hover:border-indigo-300 dark:border-slate-700 dark:bg-[#111420]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="sr-only"
          onChange={handleFileChange}
        />
        <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl border border-indigo-200/70 bg-indigo-50 text-[#4338ca] transition-transform duration-300 group-hover:scale-105 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
          <Icon name="upload" size={22} />
        </span>
        <h2 className="m-0 text-base font-bold text-[#11131c] dark:text-white">
          Drop your PDFs here
        </h2>
        <p className="mx-auto mb-0 mt-1.5 max-w-md text-[13px] text-[#52586b] dark:text-slate-400">
          Choose whether each uploaded PDF is restricted to one conversation or
          available across all conversations.
        </p>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-[#4338ca] px-4 text-[13px] font-semibold text-white transition hover:bg-[#3730a3] dark:bg-indigo-600 dark:hover:bg-indigo-500"
        >
          <Icon name="plus" size={16} />
          <span>Browse PDF files</span>
        </button>
        <p className="mb-0 mt-3 text-xs text-slate-400">
          PDF only · Up to 20 MB per file
        </p>
      </section>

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

      {recentUploads.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111420]">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="m-0 flex items-center gap-2 text-sm font-bold text-[#11131c] dark:text-white">
              <span className="grid size-6 place-items-center rounded-lg bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/15 dark:text-indigo-300">
                <Icon name="file" size={13} />
              </span>
              <span>Recent uploads</span>
            </h2>
            <Link
              to="/library"
              className="text-xs font-semibold text-[#4338ca] no-underline hover:underline dark:text-indigo-400"
            >
              Open PDF Library
            </Link>
          </div>
          <ul className="m-0 divide-y divide-slate-100 p-0 list-none dark:divide-slate-800">
            {recentUploads.map((doc) => (
              <li
                key={doc.id}
                className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <Icon name="file" size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-sm font-medium text-[#11131c] dark:text-slate-100">
                      {doc.name}
                    </p>
                    <p className="m-0 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>{formatSize(doc.size)}</span>
                      {doc.status === 'indexing' && (
                        <span className="inline-flex items-center gap-1 text-[#4338ca] dark:text-indigo-400">
                          · <Icon name="loader" size={11} className="animate-spin" />{' '}
                          Indexing...
                        </span>
                      )}
                      {doc.status === 'ready' && doc.pages && (
                        <span className="text-teal-700 dark:text-teal-300">
                          · {doc.pages} pages
                        </span>
                      )}
                      {doc.status === 'error' && (
                        <span className="text-rose-600 dark:text-rose-400">
                          · Not indexed
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {doc.status === 'error' && (
                    <button
                      type="button"
                      onClick={() => retryIndexDocument(doc.id)}
                      className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"
                    >
                      <Icon name="refresh" size={11} />
                      <span>Retry</span>
                    </button>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      doc.accessScope === 'conversation'
                        ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                        : 'bg-indigo-50 text-[#3730a3] dark:bg-indigo-500/15 dark:text-indigo-300'
                    }`}
                  >
                    <Icon
                      name={doc.accessScope === 'conversation' ? 'lock' : 'globe'}
                      size={10}
                    />
                    {doc.accessScope === 'conversation'
                      ? 'This chat only'
                      : 'All chats'}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
