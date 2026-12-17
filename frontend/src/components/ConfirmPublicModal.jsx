import { useEffect, useState } from 'react'
import { useWorkspace } from '../context/useWorkspace'
import Icon from './Icon'

export default function ConfirmPublicModal() {
  const {
    pendingScopeChange,
    conversations,
    activeConversationId,
    confirmScopeChange,
    cancelScopeChange,
  } = useWorkspace()

  const [selectedConvId, setSelectedConvId] = useState('')

  useEffect(() => {
    if (!pendingScopeChange) return
    function onKeyDown(event) {
      if (event.key === 'Escape') cancelScopeChange()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingScopeChange, cancelScopeChange])

  if (!pendingScopeChange) return null

  const { doc, nextScope } = pendingScopeChange
  const makingPublic = nextScope === 'all'
  const resolvedConvId = conversations.some((c) => c.id === selectedConvId)
    ? selectedConvId
    : activeConversationId ?? conversations[0]?.id ?? ''

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="scope-confirm-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      onClick={cancelScopeChange}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-[#141722]"
      >
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${
              makingPublic
                ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                : 'bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/15 dark:text-indigo-400'
            }`}
          >
            <Icon name={makingPublic ? 'alert' : 'lock'} size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              id="scope-confirm-title"
              className="m-0 text-sm font-semibold text-[#11131c] dark:text-white"
            >
              {makingPublic
                ? 'Share PDF with all chats?'
                : 'Make PDF private to one chat?'}
            </h2>
            <p className="mb-0 mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              <strong className="font-medium text-[#11131c] dark:text-slate-200">
                {doc.name}
              </strong>{' '}
              {makingPublic
                ? 'is currently private to one conversation. Clicking OK lets every conversation access its contents.'
                : 'is currently shared across all chats. Clicking OK restricts it to the selected conversation.'}
            </p>
          </div>
        </div>

        {!makingPublic && conversations.length > 0 && (
          <select
            aria-label="Conversation"
            value={resolvedConvId}
            onChange={(e) => setSelectedConvId(e.target.value)}
            className="mt-3 h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-[#11131c] focus:border-[#4338ca] focus:outline-none dark:border-slate-700 dark:bg-[#0d1019] dark:text-slate-100"
          >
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
            onClick={cancelScopeChange}
            className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-transparent dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => confirmScopeChange(resolvedConvId)}
            className={`h-8 rounded-lg px-3.5 text-xs font-semibold text-white ${
              makingPublic
                ? 'bg-amber-600 hover:bg-amber-700 dark:bg-amber-500 dark:text-[#090b10] dark:hover:bg-amber-400'
                : 'bg-[#4338ca] hover:bg-[#3730a3] dark:bg-indigo-600 dark:hover:bg-indigo-500'
            }`}
          >
            OK
          </button>
        </div>
      </div>
    </div>
  )
}
