import { useEffect, useState } from 'react'
import { useWorkspace } from '../context/useWorkspace'
import Icon from './Icon'

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function UploadScopeModal() {
  const {
    pendingUpload,
    conversations,
    confirmPendingUpload,
    cancelPendingUpload,
  } = useWorkspace()

  const [scope, setScope] = useState('conversation')
  const [targetConvId, setTargetConvId] = useState('__new__')

  useEffect(() => {
    if (!pendingUpload) return
    function onKeyDown(event) {
      if (event.key === 'Escape') cancelPendingUpload()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingUpload, cancelPendingUpload])

  if (!pendingUpload?.length) return null

  const resolvedConvId =
    targetConvId === '__new__' || conversations.some((c) => c.id === targetConvId)
      ? targetConvId
      : '__new__'

  const fileSummary =
    pendingUpload.length === 1
      ? `${pendingUpload[0].name} · ${formatSize(pendingUpload[0].size)}`
      : `${pendingUpload.length} PDFs selected`

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-scope-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      onClick={cancelPendingUpload}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#141722]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="upload-scope-title"
              className="m-0 text-sm font-semibold text-[#11131c] dark:text-white"
            >
              PDF access
            </h2>
            <p
              className="mb-0 mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400"
              title={fileSummary}
            >
              {fileSummary}
            </p>
          </div>

          <button
            type="button"
            onClick={cancelPendingUpload}
            aria-label="Close"
            className="-mr-1 -mt-1 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <Icon name="close" size={15} />
          </button>
        </div>

        <div className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 dark:divide-slate-700/80 dark:border-slate-700/80">
          <label
            className={`flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition ${
              scope === 'conversation'
                ? 'bg-slate-50 dark:bg-white/[0.05]'
                : 'bg-white hover:bg-slate-50/60 dark:bg-transparent dark:hover:bg-white/[0.02]'
            }`}
          >
            <input
              type="radio"
              name="pdf-access-scope"
              checked={scope === 'conversation'}
              onChange={() => setScope('conversation')}
              className="accent-[#4338ca] dark:accent-indigo-400"
            />
            <Icon
              name="lock"
              size={14}
              className="shrink-0 text-slate-500 dark:text-slate-400"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-[#11131c] dark:text-slate-100">
                Only this conversation
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Keep private to one chat
              </div>
            </div>
          </label>

          <label
            className={`flex cursor-pointer items-center gap-3 px-3.5 py-2.5 transition ${
              scope === 'all'
                ? 'bg-slate-50 dark:bg-white/[0.05]'
                : 'bg-white hover:bg-slate-50/60 dark:bg-transparent dark:hover:bg-white/[0.02]'
            }`}
          >
            <input
              type="radio"
              name="pdf-access-scope"
              checked={scope === 'all'}
              onChange={() => setScope('all')}
              className="accent-[#4338ca] dark:accent-indigo-400"
            />
            <Icon
              name="globe"
              size={14}
              className="shrink-0 text-slate-500 dark:text-slate-400"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-[#11131c] dark:text-slate-100">
                All conversations
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Available across all chats
              </div>
            </div>
          </label>
        </div>

        {scope === 'conversation' && (
          <select
            aria-label="Conversation"
            value={resolvedConvId}
            onChange={(event) => setTargetConvId(event.target.value)}
            className="mt-2.5 h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#11131c] focus:border-[#4338ca] focus:outline-none dark:border-slate-700 dark:bg-[#0d1019] dark:text-slate-100"
          >
            <option value="__new__">+ New conversation</option>
            {conversations.map((conv) => (
              <option key={conv.id} value={conv.id}>
                {conv.title}
              </option>
            ))}
          </select>
        )}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={cancelPendingUpload}
            className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-transparent dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => confirmPendingUpload(scope, resolvedConvId)}
            className="h-8 rounded-lg bg-[#4338ca] px-3.5 text-xs font-semibold text-white hover:bg-[#3730a3] dark:bg-indigo-600 dark:hover:bg-indigo-500"
          >
            Upload
          </button>
        </div>
      </div>
    </div>
  )
}
