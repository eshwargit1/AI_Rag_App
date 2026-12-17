import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Icon from '../components/Icon'
import { useWorkspace } from '../context/useWorkspace'

const SUGGESTIONS = [
  'Summarize the key points in these documents',
  'What important dates or deadlines are mentioned?',
  'List the main findings or action items',
]

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function ChatPage() {
  const {
    conversations,
    documents,
    activeConversation,
    activeConversationId,
    setActiveConversationId,
    createConversation,
    deleteConversation,
    accessibleDocuments,
    hiddenPrivateCount,
    selectedPdf,
    setSelectedPdfId,
    stageUpload,
    retryIndexDocument,
    toggleDocumentScope,
    removeDocument,
    sendQuestion,
    editMessage,
    resendMessage,
    deleteMessage,
    isAsking,
    notice,
    dismissNotice,
  } = useWorkspace()

  const [searchParams, setSearchParams] = useSearchParams()
  const [question, setQuestion] = useState('')
  const [editingMsgId, setEditingMsgId] = useState(null)
  const [editingText, setEditingText] = useState('')
  const [viewMode, setViewMode] = useState('split') // 'split' | 'chat-full' | 'pdf-max' | 'pdf-min'
  const [pdfWidth, setPdfWidth] = useState(44)
  const [isResizing, setIsResizing] = useState(false)
  const [mobileTab, setMobileTab] = useState('chat')
  const [copiedId, setCopiedId] = useState(null)

  const splitRef = useRef(null)
  const endRef = useRef(null)
  const fileInputRef = useRef(null)
  const inputRef = useRef(null)

  const urlConvId = searchParams.get('conversation')
  const syncedUrlConvRef = useRef(null)
  useEffect(() => {
    if (
      urlConvId &&
      urlConvId !== syncedUrlConvRef.current &&
      (conversations.some((c) => c.id === urlConvId) ||
        documents.some((d) => d.conversationId === urlConvId))
    ) {
      syncedUrlConvRef.current = urlConvId
      setActiveConversationId(urlConvId)
    }
  }, [urlConvId, conversations, documents, setActiveConversationId])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [activeConversation?.messages.length, isAsking])

  useEffect(() => {
    if (viewMode !== 'chat-full' && viewMode !== 'pdf-max') return
    function onKey(e) {
      if (e.key === 'Escape') setViewMode('split')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [viewMode])

  useEffect(() => {
    if (!isResizing) return
    function onMove(e) {
      const box = splitRef.current?.getBoundingClientRect()
      if (!box || box.width <= 0) return
      const pct = ((box.right - e.clientX) / box.width) * 100
      setPdfWidth(Math.min(72, Math.max(28, Math.round(pct * 10) / 10)))
    }
    function onUp() {
      setIsResizing(false)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [isResizing])

  const messages = activeConversation?.messages ?? []
  const hasPdfs = accessibleDocuments.length > 0
  const isChatFull = viewMode === 'chat-full'
  const isPdfMax = hasPdfs && viewMode === 'pdf-max'
  const isPdfMin = hasPdfs && viewMode === 'pdf-min'
  const showDesktopPdf = hasPdfs && (viewMode === 'split' || isPdfMax) && !isChatFull
  const showMobilePdf = hasPdfs && mobileTab === 'pdf'

  function handleSend(e) {
    e?.preventDefault()
    const trimmed = question.trim()
    if (!trimmed || isAsking) return
    sendQuestion(trimmed)
    setQuestion('')
  }

  function handleFileChange(e) {
    if (e.target.files?.length) stageUpload(e.target.files)
    e.target.value = ''
  }

  async function handleCopy(msg) {
    try {
      await navigator.clipboard.writeText(msg.content)
      setCopiedId(msg.id)
      setTimeout(() => setCopiedId(null), 1600)
    } catch {
      // Ignore
    }
  }

  return (
    <div
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
        isResizing ? 'cursor-col-resize select-none' : ''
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

      {/* Chat Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-3 py-2 sm:px-4 dark:border-slate-800 dark:bg-[#0d1019]">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-initial sm:gap-2">
          <select
            aria-label="Select conversation"
            value={activeConversationId ?? ''}
            onChange={(e) => {
              setActiveConversationId(e.target.value)
              setSearchParams({ conversation: e.target.value })
            }}
            className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-[#11131c] focus:border-[#4338ca] focus:outline-none sm:flex-initial sm:max-w-[220px] sm:px-2.5 dark:border-slate-700 dark:bg-[#161a29] dark:text-white"
          >
            {activeConversation?.isDraft && (
              <option value={activeConversation.id}>New conversation</option>
            )}
            {conversations.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.messages.length})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              createConversation()
              setSearchParams({})
            }}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161a29] dark:text-slate-200"
          >
            <Icon name="plus" size={13} />
            <span>New</span>
          </button>

          {!activeConversation?.isDraft && (
            <button
              type="button"
              onClick={() => deleteConversation(activeConversationId)}
              title="Delete current conversation"
              aria-label="Delete conversation"
              className="grid size-8 place-items-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-200 hover:text-rose-600 dark:border-slate-700 dark:bg-[#161a29] dark:text-slate-400"
            >
              <Icon name="trash" size={13} />
            </button>
          )}

          {hiddenPrivateCount > 0 && (
            <span className="hidden items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 sm:inline-flex dark:bg-amber-500/15 dark:text-amber-300">
              <Icon name="lock" size={10} />
              {hiddenPrivateCount} locked in other chats
            </span>
          )}
        </div>

        {/* Mobile Chat/PDF Switch */}
        {hasPdfs && (
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 lg:hidden dark:border-slate-700 dark:bg-[#161a29]">
            <button
              type="button"
              onClick={() => setMobileTab('chat')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                mobileTab === 'chat'
                  ? 'bg-[#4338ca] text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('pdf')}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${
                mobileTab === 'pdf'
                  ? 'bg-[#4338ca] text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Your PDFs ({accessibleDocuments.length})
            </button>
          </div>
        )}

        {/* Desktop View Modes */}
        <div className="hidden items-center gap-1.5 lg:flex">
          <button
            type="button"
            onClick={() =>
              setViewMode((v) => (v === 'chat-full' ? 'split' : 'chat-full'))
            }
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
              isChatFull
                ? 'border-[#4338ca] bg-[#4338ca] text-white dark:bg-indigo-600'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161a29] dark:text-slate-200'
            }`}
          >
            <Icon name={isChatFull ? 'minimize' : 'maximize'} size={13} />
            <span>{isChatFull ? 'Exit full screen' : 'Chat full screen'}</span>
          </button>

          {hasPdfs && (
            <button
              type="button"
              onClick={() =>
                setViewMode((v) =>
                  v === 'pdf-min' || v === 'chat-full' ? 'split' : 'pdf-min',
                )
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161a29] dark:text-slate-200"
            >
              <Icon name="file" size={13} />
              <span>Your PDFs ({accessibleDocuments.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Split Workspace */}
      <div ref={splitRef} className="flex min-h-0 flex-1 overflow-hidden">
        {/* Conversation Pane */}
        <section
          className={`min-h-0 min-w-0 flex-1 flex-col bg-white dark:bg-[#111420] ${
            !hasPdfs || mobileTab === 'chat' ? 'flex' : 'hidden'
          } ${isPdfMax ? 'lg:hidden' : 'lg:flex'}`}
        >
            {notice?.message && (
              <div className="px-4 pt-3">
                <div
                  role="status"
                  className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon name="alert" size={14} />
                    <span>{notice.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={dismissNotice}
                    className="p-0.5 opacity-70 hover:opacity-100"
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              </div>
            )}

            <div className="custom-scrollbar flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
              {!messages.length ? (
                <div className="flex flex-1 flex-col items-center justify-center px-5 py-8 text-center">
                  <h2 className="m-0 text-xl font-bold text-[#11131c] dark:text-white">
                    {accessibleDocuments.length
                      ? 'Ask anything about your PDFs'
                      : 'Upload a PDF to start'}
                  </h2>
                  <p className="mb-0 mt-2 max-w-md text-sm text-[#52586b] dark:text-slate-400">
                    {accessibleDocuments.length
                      ? `${accessibleDocuments.length} PDF(s) active in this conversation.`
                      : 'Upload a PDF and choose private or all-conversation access.'}
                  </p>

                  {!accessibleDocuments.length && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-[#4338ca] px-4 text-[13px] font-semibold text-white hover:bg-[#3730a3] dark:bg-indigo-600"
                    >
                      <Icon name="upload" size={15} />
                      <span>Upload PDF</span>
                    </button>
                  )}

                  <div className="mt-6 flex max-w-xl flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setQuestion(s)
                          inputRef.current?.focus()
                        }}
                        className="rounded-full border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-indigo-200 hover:text-[#4338ca] dark:border-slate-800 dark:bg-[#161a29] dark:text-slate-300"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  className={`space-y-4 p-4 sm:p-6 ${
                    isChatFull ? 'mx-auto w-full max-w-4xl' : ''
                  }`}
                >
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user'
                    const isEditing = isUser && editingMsgId === msg.id

                    return (
                      <div
                        key={msg.id}
                        className={`group flex items-start gap-3 ${
                          isUser ? 'justify-end' : ''
                        }`}
                      >
                        {!isUser && (
                          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/20 dark:text-indigo-300">
                            <Icon name="sparkles" size={15} />
                          </span>
                        )}

                        <div
                          className={`flex min-w-0 max-w-[85%] flex-col ${
                            isUser ? 'items-end' : 'items-start'
                          } ${isEditing ? 'w-full max-w-xl' : ''}`}
                        >
                          {isEditing ? (
                            <div className="w-full rounded-2xl border border-[#4338ca] bg-white p-3 shadow-xs dark:border-indigo-400 dark:bg-[#161a29]">
                              <textarea
                                rows={3}
                                autoFocus
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    setEditingMsgId(null)
                                    setEditingText('')
                                  } else if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault()
                                    const next = editingText.trim()
                                    if (next) {
                                      setEditingMsgId(null)
                                      setEditingText('')
                                      editMessage(msg.id, next)
                                    }
                                  }
                                }}
                                className="w-full resize-none border-0 bg-transparent text-[13.5px] leading-relaxed text-[#11131c] outline-none dark:text-white"
                              />
                              <div className="mt-2 flex items-center justify-end gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsgId(null)
                                    setEditingText('')
                                  }}
                                  className="h-7 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-transparent dark:text-slate-300"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={!editingText.trim() || isAsking}
                                  onClick={() => {
                                    const next = editingText.trim()
                                    if (!next) return
                                    setEditingMsgId(null)
                                    setEditingText('')
                                    editMessage(msg.id, next)
                                  }}
                                  className="h-7 rounded-lg bg-[#4338ca] px-3 text-xs font-semibold text-white hover:bg-[#3730a3] disabled:opacity-40 dark:bg-indigo-600"
                                >
                                  Save &amp; send
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`max-w-full overflow-hidden rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed sm:px-4 sm:py-3 ${
                                isUser
                                  ? 'rounded-br-sm bg-[#4338ca] text-white dark:bg-indigo-600'
                                  : msg.isError
                                    ? 'rounded-tl-sm border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200'
                                    : 'rounded-tl-sm border border-slate-200 bg-[#f8f9fc] text-[#11131c] dark:border-slate-800 dark:bg-[#161a29] dark:text-slate-100'
                              }`}
                            >
                              <p className="m-0 whitespace-pre-wrap break-words">
                                {msg.content}
                              </p>

                              {!isUser && msg.citations?.length > 0 && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2 dark:border-slate-700">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Sources:
                                  </span>
                                  {msg.citations.map((c) => (
                                    <button
                                      key={c.filename}
                                      type="button"
                                      onClick={() => {
                                        const match = accessibleDocuments.find(
                                          (d) => d.name === c.filename,
                                        )
                                        if (match) {
                                          setSelectedPdfId(match.id)
                                          if (viewMode !== 'split') {
                                            setViewMode('split')
                                          }
                                          setMobileTab('pdf')
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-medium text-[#3730a3] dark:border-indigo-500/30 dark:bg-[#0d1019] dark:text-indigo-300"
                                    >
                                      <Icon name="file" size={11} />
                                      <span className="max-w-[140px] truncate">
                                        {c.filename}
                                      </span>
                                      {c.pages?.length > 0 && (
                                        <span className="font-mono text-[10px]">
                                          p.{c.pages.join(',')}
                                        </span>
                                      )}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* ChatGPT-style Small Message Action Icons */}
                          {!isEditing && (
                            <div className="mt-1 flex items-center gap-1 px-1 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100">
                              {isUser ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isAsking}
                                    onClick={() => {
                                      setEditingMsgId(msg.id)
                                      setEditingText(msg.content)
                                    }}
                                    title="Edit message"
                                    aria-label="Edit message"
                                    className="grid size-6 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <Icon name="pencil" size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isAsking}
                                    onClick={() => resendMessage(msg.id)}
                                    title="Resend message"
                                    aria-label="Resend message"
                                    className="grid size-6 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <Icon name="refresh" size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteMessage(msg.id)}
                                    title="Delete message"
                                    aria-label="Delete message"
                                    className="grid size-6 place-items-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                                  >
                                    <Icon name="trash" size={12} />
                                  </button>
                                </>
                              ) : (
                                <>
                                  {!msg.isError && (
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(msg)}
                                      title="Copy answer"
                                      aria-label="Copy answer"
                                      className="grid size-6 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                    >
                                      <Icon
                                        name={copiedId === msg.id ? 'check' : 'copy'}
                                        size={12}
                                      />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isAsking}
                                    onClick={() => resendMessage(msg.id)}
                                    title="Regenerate answer"
                                    aria-label="Regenerate answer"
                                    className="grid size-6 place-items-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                                  >
                                    <Icon name="refresh" size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteMessage(msg.id)}
                                    title="Delete message"
                                    aria-label="Delete message"
                                    className="grid size-6 place-items-center rounded-md text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                                  >
                                    <Icon name="trash" size={12} />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}

                  {isAsking && (
                    <div
                      role="status"
                      className="flex items-start gap-3"
                    >
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-indigo-50 text-[#4338ca] dark:bg-indigo-500/20 dark:text-indigo-300">
                        <Icon
                          name="sparkles"
                          size={15}
                          className="animate-pulse"
                        />
                      </span>
                      <div className="w-full max-w-md rounded-2xl rounded-tl-sm border border-slate-200 bg-[#f8f9fc] px-4 py-3.5 dark:border-slate-800 dark:bg-[#161a29]">
                        <div className="flex items-center gap-2">
                          <Icon
                            name="loader"
                            size={14}
                            className="animate-spin text-[#4338ca] dark:text-indigo-400"
                          />
                          <span className="text-xs font-semibold text-[#11131c] dark:text-slate-100">
                            Reading your PDFs &amp; drafting answer
                          </span>
                          <span className="inline-flex gap-1">
                            <span className="size-1.5 animate-bounce rounded-full bg-[#4338ca] [animation-delay:0ms] dark:bg-indigo-400" />
                            <span className="size-1.5 animate-bounce rounded-full bg-[#4338ca] [animation-delay:150ms] dark:bg-indigo-400" />
                            <span className="size-1.5 animate-bounce rounded-full bg-[#4338ca] [animation-delay:300ms] dark:bg-indigo-400" />
                          </span>
                        </div>
                        <div className="mt-3 space-y-2">
                          <div className="h-2 w-11/12 animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
                          <div className="h-2 w-3/4 animate-pulse rounded-full bg-slate-200 dark:bg-slate-700" />
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={endRef} />
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSend}
              className={`m-3 rounded-2xl border border-slate-200 bg-white p-2.5 focus-within:border-[#4338ca] sm:mx-5 sm:mb-4 dark:border-slate-700/80 dark:bg-[#161a29] ${
                isChatFull ? 'mx-auto w-full max-w-4xl' : ''
              }`}
            >
              <div className="flex items-end gap-2">
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      handleSend()
                    }
                  }}
                  placeholder="Ask a question about your PDFs..."
                  className="max-h-32 min-h-10 flex-1 resize-none border-0 bg-transparent px-2 py-2 text-sm text-[#11131c] outline-none placeholder:text-slate-400 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={!question.trim() || isAsking}
                  aria-label="Send"
                  className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#4338ca] text-white disabled:opacity-40 dark:bg-indigo-600"
                >
                  <Icon
                    name={isAsking ? 'loader' : 'send'}
                    size={16}
                    className={isAsking ? 'animate-spin' : ''}
                  />
                </button>
              </div>
            </form>
        </section>

        {/* Drag Divider */}
        {hasPdfs && viewMode === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize PDF view (double-click to reset)"
            onPointerDown={(e) => {
              e.preventDefault()
              setIsResizing(true)
            }}
            onDoubleClick={() => setPdfWidth(44)}
            className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center border-l border-slate-200 bg-slate-100 hover:bg-indigo-100 lg:flex dark:border-slate-800 dark:bg-[#161a29]"
          >
            <Icon name="gripVertical" size={14} className="text-slate-400" />
          </div>
        )}

        {/* Right "Your PDFs" Viewer */}
        {(showDesktopPdf || showMobilePdf) && (
          <aside
            style={
              viewMode === 'split' && !isPdfMax
                ? { '--pdf-pane-w': `${pdfWidth}%` }
                : undefined
            }
            className={`min-h-0 min-w-0 flex-col overflow-hidden border-slate-200 bg-[#f8f9fc] lg:border-l dark:border-slate-800 dark:bg-[#090b10] ${
              showMobilePdf ? 'flex w-full' : 'hidden'
            } ${
              isPdfMax
                ? 'lg:flex lg:w-full'
                : viewMode === 'split' && !isChatFull
                  ? 'lg:flex lg:w-[var(--pdf-pane-w)]'
                  : 'lg:hidden'
            }`}
          >
            <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-4 dark:border-slate-800 dark:bg-[#111420]">
              <span className="truncate text-sm font-bold text-[#11131c] dark:text-white">
                Your PDFs ({accessibleDocuments.length})
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                {selectedPdf?.previewUrl && (
                  <a
                    href={selectedPdf.previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open PDF in full screen tab"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#4338ca] no-underline hover:bg-slate-50 dark:border-slate-700 dark:bg-[#161a29] dark:text-indigo-300"
                  >
                    <Icon name="externalLink" size={13} />
                    <span>Open</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#11131c] dark:border-slate-700 dark:bg-[#161a29] dark:text-slate-100"
                >
                  <Icon name="plus" size={13} />
                  <span>Upload</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('pdf-min')}
                  title="Minimize PDF panel"
                  className="hidden size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 lg:grid dark:border-slate-700 dark:text-slate-300"
                >
                  <Icon name="minus" size={14} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setViewMode((v) => (v === 'pdf-max' ? 'split' : 'pdf-max'))
                  }
                  title={isPdfMax ? 'Restore split view' : 'Maximize PDF'}
                  className="hidden size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 lg:grid dark:border-slate-700 dark:text-slate-300"
                >
                  <Icon name={isPdfMax ? 'minimize' : 'maximize'} size={13} />
                </button>
              </div>
            </div>

            {accessibleDocuments.length > 0 && (
              <div className="max-h-28 shrink-0 space-y-1.5 overflow-y-auto border-b border-slate-200 bg-white/80 p-2 sm:p-2.5 lg:max-h-40 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden dark:border-slate-800 dark:bg-[#0d1019]">
                {accessibleDocuments.map((doc) => {
                  const isSelected = doc.id === selectedPdf?.id
                  const isPrivate = doc.accessScope === 'conversation'
                  return (
                    <div
                      key={doc.id}
                      className={`flex min-w-0 items-center justify-between gap-2 overflow-hidden rounded-xl border px-2.5 py-2 ${
                        isSelected
                          ? 'border-[#4338ca] bg-indigo-50/60 dark:border-indigo-400 dark:bg-indigo-500/15'
                          : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111420]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedPdfId(doc.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span
                          className={`grid size-7 shrink-0 place-items-center rounded-lg ${
                            isSelected
                              ? 'bg-[#4338ca] text-white dark:bg-indigo-600'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          <Icon name="file" size={13} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="m-0 truncate text-xs font-semibold text-[#11131c] dark:text-slate-100">
                            {doc.name}
                          </p>
                          <p className="m-0 text-[11px] text-slate-500 dark:text-slate-400">
                            {formatSize(doc.size)}
                            {doc.status === 'indexing'
                              ? ' · Indexing...'
                              : doc.pages
                                ? ` · ${doc.pages}p`
                                : ''}
                          </p>
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        {doc.status === 'error' && (
                          <button
                            type="button"
                            onClick={() => retryIndexDocument(doc.id)}
                            className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700"
                          >
                            <Icon name="refresh" size={10} />
                            <span>Retry</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleDocumentScope(doc.id)}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            isPrivate
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                              : 'bg-indigo-100 text-[#3730a3] dark:bg-indigo-500/20 dark:text-indigo-300'
                          }`}
                        >
                          <Icon name={isPrivate ? 'lock' : 'globe'} size={10} />
                          <span>{isPrivate ? 'This chat' : 'All'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeDocument(doc.id)}
                          aria-label={`Remove ${doc.name}`}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Icon name="close" size={13} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col p-1.5 sm:p-3">
              {selectedPdf?.previewUrl ? (
                <iframe
                  title={selectedPdf.name}
                  src={`${selectedPdf.previewUrl}#navpanes=0&view=FitH`}
                  className={`h-full min-h-[320px] w-full flex-1 rounded-xl border border-slate-200 bg-white dark:border-slate-800 ${
                    isResizing ? 'pointer-events-none' : ''
                  }`}
                />
              ) : selectedPdf?.thumbnail ? (
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111420]">
                  <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto bg-slate-100 p-2 sm:p-3 dark:bg-[#0b0e17]">
                    <img
                      src={selectedPdf.thumbnail}
                      alt={`${selectedPdf.name} first page preview`}
                      className="mx-auto w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xs dark:border-slate-700"
                    />
                  </div>
                  <div className="shrink-0 border-t border-slate-200 px-3 py-2 text-center text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Showing page 1 preview. Re-upload in this session to browse all pages.
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-[#111420]">
                  <Icon name="file" size={24} className="mb-2 text-slate-400" />
                  <p className="m-0 text-sm font-semibold text-[#11131c] dark:text-white">
                    {selectedPdf ? selectedPdf.name : 'No PDF selected'}
                  </p>
                  <p className="mb-0 mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {selectedPdf
                      ? 'Re-upload this PDF in the current session to view its pages inline.'
                      : 'Upload a PDF to view it here beside your conversation.'}
                  </p>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Minimized PDF Dock */}
        {isPdfMin && (
          <div className="hidden w-11 shrink-0 flex-col items-center justify-between border-l border-slate-200 bg-white py-3 lg:flex dark:border-slate-800 dark:bg-[#111420]">
            <button
              type="button"
              onClick={() => setViewMode('split')}
              title="Restore PDF panel"
              className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
            >
              <Icon name="maximize" size={13} />
            </button>
            <span className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase [writing-mode:vertical-rl]">
              Your PDFs ({accessibleDocuments.length})
            </span>
            <Icon name="file" size={15} className="text-rose-500" />
          </div>
        )}
      </div>
    </div>
  )
}
