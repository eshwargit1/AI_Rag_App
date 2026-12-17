import { useEffect } from 'react'
import { useWorkspace } from '../context/useWorkspace'
import Icon from './Icon'

export default function ConfirmDeleteModal() {
  const { pendingDelete, confirmDeleteDocument, cancelDeleteDocument } =
    useWorkspace()

  useEffect(() => {
    if (!pendingDelete) return
    function onKeyDown(event) {
      if (event.key === 'Escape') cancelDeleteDocument()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingDelete, cancelDeleteDocument])

  if (!pendingDelete) return null

  const isAll = pendingDelete.type === 'all'
  const isConversation = pendingDelete.type === 'conversation'

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="delete-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      onClick={cancelDeleteDocument}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#141722]"
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
            <Icon name="trash" size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id="delete-confirm-title"
              className="m-0 text-sm font-semibold text-[#11131c] dark:text-white"
            >
              {isConversation
                ? 'Delete conversation?'
                : isAll
                  ? 'Delete all PDFs?'
                  : 'Delete PDF?'}
            </h2>
            <p className="mb-0 mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {isConversation ? (
                <>
                  <strong className="font-medium text-[#11131c] dark:text-slate-200">
                    {pendingDelete.conv.title}
                  </strong>{' '}
                  and its messages
                  {pendingDelete.privateCount > 0
                    ? ` (including ${pendingDelete.privateCount} private PDF${pendingDelete.privateCount === 1 ? '' : 's'})`
                    : ''}{' '}
                  will be permanently deleted.
                </>
              ) : isAll ? (
                <>
                  All {pendingDelete.count} PDFs will be permanently removed
                  from your workspace.
                </>
              ) : (
                <>
                  <strong className="font-medium text-[#11131c] dark:text-slate-200">
                    {pendingDelete.doc.name}
                  </strong>{' '}
                  will be removed from your workspace.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={cancelDeleteDocument}
            className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-transparent dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmDeleteDocument}
            className="h-8 rounded-lg bg-rose-600 px-3.5 text-xs font-semibold text-white hover:bg-rose-700 dark:bg-rose-500 dark:hover:bg-rose-400"
          >
            {isAll ? 'Delete all' : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  )
}

