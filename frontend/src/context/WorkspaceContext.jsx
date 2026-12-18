import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  askQuestion,
  clearDocumentsApi,
  deleteConversationApi,
  deleteDocumentApi,
  deleteSession,
  fetchWorkspace,
  getDocumentFileUrl,
  loginUser,
  registerUser,
  setAuthToken,
  syncConversationApi,
  updateDocumentScopeApi,
  uploadPdf,
} from '../api'
import { WorkspaceContext } from './useWorkspace'

const DOCS_KEY = 'pagewise.v2.documents'
const CONVS_KEY = 'pagewise.v2.conversations'
const ACTIVE_CONV_KEY = 'pagewise.v2.activeConversationId'
const AUTH_KEY = 'pagewise.v2.auth'
const THEME_KEY = 'pagewise.theme'
const MAX_FILE_BYTES = 20 * 1024 * 1024

function makeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`
}

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage quota errors
  }
}

function getInitialTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY)
    if (saved === 'dark') return 'dark'
  } catch {
    // Ignore
  }
  return 'light'
}

export function WorkspaceProvider({ children }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [theme, setTheme] = useState(getInitialTheme)
  const [documents, setDocuments] = useState(() => {
    const saved = readJson(DOCS_KEY, [])
    return Array.isArray(saved)
      ? saved.map((d) =>
          d.status === 'indexing' ? { ...d, status: 'pending' } : d,
        )
      : []
  })
  const [conversations, setConversations] = useState(() => {
    const saved = readJson(CONVS_KEY, [])
    return Array.isArray(saved) ? saved : []
  })
  const [activeConversationId, setActiveConversationId] = useState(() => {
    const savedId = readJson(ACTIVE_CONV_KEY, null)
    return typeof savedId === 'string' && savedId ? savedId : makeId()
  })
  const [previewUrls, setPreviewUrls] = useState({})
  const [selectedPdfId, setSelectedPdfId] = useState(null)
  const [pendingUpload, setPendingUpload] = useState(null)
  const [uploadProcess, setUploadProcess] = useState(null)
  const [pendingScopeChange, setPendingScopeChange] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [isAsking, setIsAsking] = useState(false)
  const [notice, setNotice] = useState(null)
  const [authSession, setAuthSession] = useState(() => {
    const saved = readJson(AUTH_KEY, null)
    if (saved?.user && saved?.token) {
      setAuthToken(saved.token)
      return saved
    }
    setAuthToken('')
    return null
  })
  const [isWorkspaceLoading, setIsWorkspaceLoading] = useState(false)
  const [authModalMode, setAuthModalMode] = useState(null) // null | 'register' | 'login'

  const previewUrlsRef = useRef(previewUrls)
  const filesRef = useRef({})
  const conversationsRef = useRef(conversations)

  useEffect(() => {
    previewUrlsRef.current = previewUrls
  }, [previewUrls])

  useEffect(() => {
    conversationsRef.current = conversations
  }, [conversations])

  useEffect(() => {
    return () => {
      Object.values(previewUrlsRef.current).forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  useEffect(() => {
    const isDark = theme === 'dark'
    document.documentElement.classList.toggle('dark', isDark)
    document.documentElement.style.colorScheme = theme
    try {
      window.localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Ignore
    }
  }, [theme])

  useEffect(() => writeJson(DOCS_KEY, documents), [documents])
  useEffect(() => writeJson(CONVS_KEY, conversations), [conversations])
  useEffect(() => {
    if (authSession?.token) {
      setAuthToken(authSession.token)
      writeJson(AUTH_KEY, authSession)
    } else {
      setAuthToken('')
      try {
        window.localStorage.removeItem(AUTH_KEY)
      } catch {
        // Ignore
      }
    }
  }, [authSession])

  useEffect(() => {
    const token = authSession?.token
    if (!token) return
    let cancelled = false
    setAuthToken(token)

    fetchWorkspace()
      .then((data) => {
        if (cancelled) return
        if (Array.isArray(data?.documents)) {
          setDocuments(data.documents)
        }
        if (Array.isArray(data?.conversations)) {
          setConversations(data.conversations)
          setActiveConversationId((prevId) => {
            const hasConv = data.conversations.some((c) => c.id === prevId)
            const hasDocConv =
              Array.isArray(data?.documents) &&
              data.documents.some((d) => d.conversationId === prevId)
            return hasConv || hasDocConv
              ? prevId
              : (data.conversations[0]?.id ?? makeId())
          })
        }
      })
      .catch((err) => {
        if (cancelled) return
        if (err?.status === 401) {
          setAuthSession(null)
          setDocuments([])
          setConversations([])
        }
      })
      .finally(() => {
        if (!cancelled) setIsWorkspaceLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [authSession?.token])

  const activeConversation = useMemo(() => {
    const existing = conversations.find((c) => c.id === activeConversationId)
    if (existing) return existing
    return {
      id: activeConversationId || 'draft',
      title: 'New conversation',
      createdAt: null,
      updatedAt: null,
      messages: [],
      isDraft: true,
    }
  }, [conversations, activeConversationId])

  useEffect(() => {
    if (activeConversation && !activeConversation.isDraft) {
      writeJson(ACTIVE_CONV_KEY, activeConversation.id)
    }
  }, [activeConversation])

  useEffect(() => {
    function onStorage(event) {
      if (event.key === DOCS_KEY) setDocuments(readJson(DOCS_KEY, []))
      if (event.key === CONVS_KEY) {
        const next = readJson(CONVS_KEY, [])
        if (Array.isArray(next)) setConversations(next)
      }
      if (event.key === ACTIVE_CONV_KEY) {
        setActiveConversationId(readJson(ACTIVE_CONV_KEY, null))
      }
      if (event.key === AUTH_KEY) {
        const next = readJson(AUTH_KEY, null)
        setAuthSession(next?.user && next?.token ? next : null)
      }
      if (event.key === THEME_KEY && (event.newValue === 'dark' || event.newValue === 'light')) {
        setTheme(event.newValue)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const accessibleDocuments = useMemo(
    () =>
      documents.filter(
        (doc) =>
          doc.accessScope === 'all' ||
          doc.conversationId === activeConversation?.id,
      ),
    [documents, activeConversation],
  )

  const hiddenPrivateCount = useMemo(
    () =>
      documents.filter(
        (doc) =>
          doc.accessScope === 'conversation' &&
          doc.conversationId !== activeConversation?.id,
      ).length,
    [documents, activeConversation],
  )

  const selectedPdf = useMemo(() => {
    const doc =
      accessibleDocuments.find((d) => d.id === selectedPdfId) ??
      accessibleDocuments[0] ??
      null
    if (!doc) return null
    const fallbackUrl = doc.hasFile
      ? getDocumentFileUrl(doc.id, authSession?.token)
      : null
    return { ...doc, previewUrl: previewUrls[doc.id] ?? fallbackUrl }
  }, [accessibleDocuments, selectedPdfId, previewUrls, authSession?.token])

  const stageUpload = useCallback(
    (fileList) => {
      const existing = new Set(
        documents.map((d) => `${d.name.toLowerCase()}::${d.size}`),
      )
      const staged = []
      let invalid = 0
      let oversized = 0
      let duplicate = 0

      for (const file of Array.from(fileList ?? [])) {
        const isPdf =
          file.type === 'application/pdf' ||
          file.name.toLowerCase().endsWith('.pdf')
        if (!isPdf) {
          invalid += 1
        } else if (file.size > MAX_FILE_BYTES) {
          oversized += 1
        } else if (existing.has(`${file.name.toLowerCase()}::${file.size}`)) {
          duplicate += 1
        } else {
          existing.add(`${file.name.toLowerCase()}::${file.size}`)
          staged.push({ id: makeId(), name: file.name, size: file.size, file })
        }
      }

      const warnings = []
      if (duplicate) warnings.push(`Skipped ${duplicate} duplicate PDF(s).`)
      if (invalid) warnings.push(`Skipped ${invalid} non-PDF file(s).`)
      if (oversized) warnings.push(`Skipped ${oversized} file(s) over 20 MB.`)
      if (warnings.length) {
        setNotice({ message: warnings.join(' '), tone: 'warning' })
      }
      if (staged.length) setPendingUpload(staged)
    },
    [documents],
  )

  const confirmPendingUpload = useCallback(
    async (accessScope, targetConversationId) => {
      if (!pendingUpload?.length) return
      const items = pendingUpload
      let scopedConvId = null

      if (accessScope === 'conversation') {
        if (!targetConversationId || targetConversationId === '__new__') {
          scopedConvId = activeConversation?.isDraft
            ? activeConversation.id
            : makeId()
          setActiveConversationId(scopedConvId)
        } else {
          scopedConvId = targetConversationId
          setActiveConversationId(targetConversationId)
        }
      }

      const now = Date.now()
      const nextUrls = {}
      const newDocs = items.map((item) => {
        nextUrls[item.id] = URL.createObjectURL(item.file)
        filesRef.current[item.id] = item.file
        return {
          id: item.id,
          name: item.name,
          size: item.size,
          addedAt: now,
          accessScope,
          conversationId: scopedConvId,
          status: 'indexing',
          pages: null,
          thumbnail: null,
          error: null,
        }
      })

      const totalSize = items.reduce((sum, item) => sum + item.file.size, 0)
      const displayFile =
        items.length === 1
          ? items[0].name
          : `${items[0].name} (+${items.length - 1} more)`
      const runId = makeId()

      // Close scope modal and open Indexing Queue immediately before network calls
      setPreviewUrls((prev) => ({ ...prev, ...nextUrls }))
      setDocuments((prev) => [...prev, ...newDocs])
      setSelectedPdfId(newDocs[0].id)
      setPendingUpload(null)
      setUploadProcess({
        id: runId,
        phase: 'processing',
        filename: displayFile,
        size: totalSize,
        count: items.length,
        pages: null,
        title:
          items.length === 1
            ? `Processing ${items[0].name}`
            : `Processing ${items.length} PDFs`,
        detail: 'Extracting & embedding text...',
      })
      setNotice({
        message: `Indexing ${newDocs.length} PDF${newDocs.length === 1 ? '' : 's'}...`,
        tone: 'info',
      })

      const results = await Promise.allSettled(
        items.map((item) =>
          uploadPdf(item.id, item.file, {
            accessScope,
            conversationId: scopedConvId,
          }),
        ),
      )

      const outcomes = new Map()
      let ok = 0
      let firstErr = null
      results.forEach((res, i) => {
        const id = items[i].id
        if (res.status === 'fulfilled') {
          ok += 1
          outcomes.set(id, {
            status: 'ready',
            pages: res.value.pages,
            thumbnail: res.value.thumbnail ?? null,
            hasFile: true,
            error: null,
          })
        } else {
          const msg =
            res.reason instanceof Error ? res.reason.message : 'Indexing failed.'
          if (!firstErr) firstErr = msg
          outcomes.set(id, { status: 'error', error: msg })
        }
      })

      setDocuments((prev) =>
        prev.map((doc) =>
          outcomes.has(doc.id) ? { ...doc, ...outcomes.get(doc.id) } : doc,
        ),
      )

      const totalPages = [...outcomes.values()].reduce(
        (sum, item) => sum + (item.pages ?? 0),
        0,
      )

      if (ok === items.length) {
        setUploadProcess({
          id: runId,
          phase: 'done',
          filename: displayFile,
          size: totalSize,
          count: items.length,
          pages: totalPages || null,
          title: ok === 1 ? `${items[0].name} ready` : `${ok} PDFs ready`,
          detail: 'Indexed and ready for chat.',
        })
        setNotice({
          message: `Indexed ${ok} PDF${ok === 1 ? '' : 's'}. Ready for questions.`,
          tone: 'success',
        })
      } else {
        setUploadProcess({
          id: runId,
          phase: 'error',
          filename: displayFile,
          size: totalSize,
          count: items.length,
          pages: totalPages || null,
          title: 'PDF processing failed',
          detail: firstErr ?? 'Failed to index uploaded PDFs.',
        })
        setNotice({
          message: firstErr ?? 'Failed to index uploaded PDFs.',
          tone: 'warning',
        })
      }

      if (ok > 0 && location.pathname !== '/chat') {
        navigate(
          scopedConvId
            ? `/chat?conversation=${encodeURIComponent(scopedConvId)}`
            : '/chat',
        )
      }
    },
    [pendingUpload, activeConversation, location.pathname, navigate],
  )

  const retryIndexDocument = useCallback(async (docId) => {
    const file = filesRef.current[docId]
    if (!file) {
      setNotice({
        message: 'Re-upload this PDF in the current session to index it.',
        tone: 'warning',
      })
      return
    }
    const retryId = makeId()
    setDocuments((prev) =>
      prev.map((d) =>
        d.id === docId ? { ...d, status: 'indexing', error: null } : d,
      ),
    )
    setUploadProcess({
      id: retryId,
      phase: 'processing',
      filename: file.name,
      size: file.size,
      count: 1,
      pages: null,
      title: `Processing ${file.name}`,
      detail: 'Extracting & embedding text...',
    })
    try {
      const targetDoc = documents.find((d) => d.id === docId)
      const data = await uploadPdf(docId, file, {
        accessScope: targetDoc?.accessScope ?? 'all',
        conversationId: targetDoc?.conversationId ?? null,
      })
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: 'ready',
                pages: data.pages,
                thumbnail: data.thumbnail ?? d.thumbnail ?? null,
                hasFile: true,
                error: null,
              }
            : d,
        ),
      )
      setUploadProcess({
        id: retryId,
        phase: 'done',
        filename: file.name,
        size: file.size,
        count: 1,
        pages: data.pages,
        title: `${file.name} ready`,
        detail: `Indexed ${data.pages} pages.`,
      })
      setNotice({
        message: `Indexed "${file.name}" (${data.pages} pages).`,
        tone: 'success',
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Indexing failed.'
      setDocuments((prev) =>
        prev.map((d) =>
          d.id === docId ? { ...d, status: 'error', error: msg } : d,
        ),
      )
      setUploadProcess({
        id: retryId,
        phase: 'error',
        filename: file.name,
        size: file.size,
        count: 1,
        pages: null,
        title: 'PDF processing failed',
        detail: msg,
      })
      setNotice({ message: msg, tone: 'warning' })
    }
  }, [documents])

  const toggleDocumentScope = useCallback(
    (docId) => {
      const target = documents.find((d) => d.id === docId)
      if (!target) return
      const nextScope =
        target.accessScope === 'conversation' ? 'all' : 'conversation'
      setPendingScopeChange({ doc: target, nextScope })
    },
    [documents],
  )

  const confirmScopeChange = useCallback(
    (targetConversationId) => {
      if (!pendingScopeChange) return
      const { doc, nextScope } = pendingScopeChange
      const nextConversationId =
        nextScope === 'conversation'
          ? targetConversationId || activeConversation?.id || null
          : null
      setDocuments((prev) =>
        prev.map((item) => {
          if (item.id !== doc.id) return item
          return {
            ...item,
            accessScope: nextScope,
            conversationId: nextConversationId,
          }
        }),
      )
      setPendingScopeChange(null)
      updateDocumentScopeApi(doc.id, {
        accessScope: nextScope,
        conversationId: nextConversationId,
      }).catch(() => {})
    },
    [pendingScopeChange, activeConversation],
  )

  const cancelScopeChange = useCallback(() => {
    setPendingScopeChange(null)
  }, [])

  const removeDocument = useCallback(
    (docId) => {
      const target = documents.find((d) => d.id === docId)
      if (!target) return
      setPendingDelete({ type: 'single', doc: target })
    },
    [documents],
  )

  const clearDocuments = useCallback(() => {
    if (!documents.length) return
    setPendingDelete({ type: 'all', count: documents.length })
  }, [documents.length])

  const confirmDeleteDocument = useCallback(() => {
    if (!pendingDelete) return

    if (pendingDelete.type === 'conversation') {
      const convId = pendingDelete.conv.id
      const removedPdfIds = new Set()
      documents.forEach((d) => {
        if (d.accessScope === 'conversation' && d.conversationId === convId) {
          removedPdfIds.add(d.id)
          delete filesRef.current[d.id]
        }
      })
      if (removedPdfIds.size > 0) {
        setPreviewUrls((prev) => {
          const copy = { ...prev }
          removedPdfIds.forEach((id) => {
            if (copy[id]) {
              URL.revokeObjectURL(copy[id])
              delete copy[id]
            }
          })
          return copy
        })
      }
      setDocuments((prev) =>
        prev.filter(
          (d) =>
            !(d.accessScope === 'conversation' && d.conversationId === convId),
        ),
      )
      setConversations((prev) => {
        const rest = prev.filter((c) => c.id !== convId)
        if (activeConversation?.id === convId) {
          setActiveConversationId(rest[0]?.id ?? makeId())
        }
        return rest
      })
      setPendingDelete(null)
      deleteConversationApi(convId).catch(() => {})
      return
    }

    if (pendingDelete.type === 'all') {
      documents.forEach((d) => {
        delete filesRef.current[d.id]
      })
      Object.values(previewUrlsRef.current).forEach((u) =>
        URL.revokeObjectURL(u),
      )
      setPreviewUrls({})
      setDocuments([])
      setSelectedPdfId(null)
      setPendingDelete(null)
      clearDocumentsApi().catch(() => {})
      return
    }

    const docId = pendingDelete.doc.id
    delete filesRef.current[docId]
    deleteSession(docId)
    deleteDocumentApi(docId).catch(() => {})
    setPreviewUrls((prev) => {
      if (prev[docId]) URL.revokeObjectURL(prev[docId])
      const copy = { ...prev }
      delete copy[docId]
      return copy
    })
    setDocuments((prev) => prev.filter((d) => d.id !== docId))
    setPendingDelete(null)
  }, [pendingDelete, documents, activeConversation])

  const cancelDeleteDocument = useCallback(() => {
    setPendingDelete(null)
  }, [])

  const createConversation = useCallback(() => {
    const draftId = makeId()
    setActiveConversationId(draftId)
    setNotice(null)
    return draftId
  }, [])

  const startFreshConversation = useCallback(() => {
    if (activeConversation?.isDraft) {
      setNotice(null)
      return activeConversation.id
    }
    return createConversation()
  }, [activeConversation, createConversation])

  const deleteConversation = useCallback(
    (convId) => {
      const target = conversations.find((c) => c.id === convId)
      if (!target) return
      const privateCount = documents.filter(
        (d) => d.accessScope === 'conversation' && d.conversationId === convId,
      ).length
      setPendingDelete({ type: 'conversation', conv: target, privateCount })
    },
    [conversations, documents],
  )

  const fetchAndAppendAnswer = useCallback(
    async (convId, questionText) => {
      setIsAsking(true)
      try {
        const sessionIds = accessibleDocuments.map((d) => d.id)
        const existingConv = conversationsRef.current.find((c) => c.id === convId)
        const priorMessages = existingConv?.messages ?? []
        const lastMessage = priorMessages[priorMessages.length - 1]
        const hasPendingQuestion =
          lastMessage?.role === 'user' && lastMessage.content === questionText
        const chatHistory = priorMessages
          .slice(0, hasPendingQuestion ? -1 : undefined)
          .filter(
            (message) =>
              !message.isError &&
              (message.role === 'user' || message.role === 'assistant'),
          )
          .slice(-6)
          .map((message) => ({
            role: message.role,
            content: message.content.slice(0, 4000),
          }))
        let data
        try {
          data = await askQuestion(sessionIds, questionText, chatHistory)
        } catch (firstErr) {
          const reuploadable = accessibleDocuments.filter(
            (d) => filesRef.current[d.id],
          )
          if (
            reuploadable.length &&
            firstErr instanceof Error &&
            firstErr.message.includes('Upload and process a PDF')
          ) {
            await Promise.all(
              reuploadable.map((d) => uploadPdf(d.id, filesRef.current[d.id])),
            )
            data = await askQuestion(sessionIds, questionText, chatHistory)
          } else {
            throw firstErr
          }
        }

        const aiMsg = {
          id: makeId(),
          role: 'assistant',
          content: data.answer,
          citations: data.source_citations ?? [],
          createdAt: Date.now(),
        }
        if (existingConv) {
          const updatedConv = {
            ...existingConv,
            updatedAt: Date.now(),
            messages: [...existingConv.messages, aiMsg],
          }
          conversationsRef.current = conversationsRef.current.map((conv) =>
            conv.id === convId ? updatedConv : conv,
          )
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? updatedConv : c)),
          )
          syncConversationApi(updatedConv).catch(() => {})
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to answer right now.'
        setNotice({ message: msg, tone: 'warning' })
        const existingConv = conversationsRef.current.find((c) => c.id === convId)
        if (existingConv) {
          const errConv = {
            ...existingConv,
            updatedAt: Date.now(),
            messages: [
              ...existingConv.messages,
              {
                id: makeId(),
                role: 'assistant',
                content: msg,
                isError: true,
                createdAt: Date.now(),
              },
            ],
          }
          conversationsRef.current = conversationsRef.current.map((conv) =>
            conv.id === convId ? errConv : conv,
          )
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? errConv : c)),
          )
          syncConversationApi(errConv).catch(() => {})
        }
      } finally {
        setIsAsking(false)
      }
    },
    [accessibleDocuments],
  )

  const sendQuestion = useCallback(
    async (text) => {
      if (isAsking) return
      setNotice(null)
      if (!accessibleDocuments.length) {
        setNotice({
          message:
            'Upload a PDF for this conversation (or share one across all chats) before asking a question.',
          tone: 'warning',
        })
        return
      }

      const convId = activeConversation?.id
      if (!convId) return
      const now = Date.now()
      const userMsg = {
        id: makeId(),
        role: 'user',
        content: text,
        createdAt: now,
      }

      const autoTitle =
        text.length > 42 ? `${text.slice(0, 40).trimEnd()}…` : text
      const existingConv = conversationsRef.current.find((c) => c.id === convId)
      const nextConv = existingConv
        ? {
            ...existingConv,
            title:
              existingConv.messages.length === 0 &&
              existingConv.title === 'New conversation'
                ? autoTitle
                : existingConv.title,
            updatedAt: now,
            messages: [...existingConv.messages, userMsg],
          }
        : {
            id: convId,
            title: autoTitle,
            createdAt: now,
            updatedAt: now,
            messages: [userMsg],
          }

      conversationsRef.current = existingConv
        ? conversationsRef.current.map((c) => (c.id === convId ? nextConv : c))
        : [nextConv, ...conversationsRef.current]

      setConversations(conversationsRef.current)
      syncConversationApi(nextConv).catch(() => {})

      await fetchAndAppendAnswer(convId, text)
    },
    [accessibleDocuments, activeConversation, isAsking, fetchAndAppendAnswer],
  )

  const editMessage = useCallback(
    async (messageId, newText) => {
      const trimmed = newText.trim()
      if (!trimmed || isAsking) return
      setNotice(null)

      if (!accessibleDocuments.length) {
        setNotice({
          message:
            'Upload a PDF for this conversation before asking a question.',
          tone: 'warning',
        })
        return
      }

      const convId = activeConversation?.id
      if (!convId || activeConversation?.isDraft) return

      const msgIndex = activeConversation.messages.findIndex(
        (m) => m.id === messageId,
      )
      if (msgIndex === -1) return

      const now = Date.now()
      const targetConv = conversationsRef.current.find((c) => c.id === convId)
      if (!targetConv) return
      const updated = targetConv.messages
        .slice(0, msgIndex + 1)
        .map((m, idx) =>
          idx === msgIndex ? { ...m, content: trimmed, editedAt: now } : m,
        )
      const nextTitle =
        msgIndex === 0
          ? trimmed.length > 42
            ? `${trimmed.slice(0, 40).trimEnd()}…`
            : trimmed
          : targetConv.title
      const nextConv = {
        ...targetConv,
        title: nextTitle,
        updatedAt: now,
        messages: updated,
      }
      conversationsRef.current = conversationsRef.current.map((c) =>
        c.id === convId ? nextConv : c,
      )
      setConversations(conversationsRef.current)
      syncConversationApi(nextConv).catch(() => {})

      await fetchAndAppendAnswer(convId, trimmed)
    },
    [accessibleDocuments, activeConversation, isAsking, fetchAndAppendAnswer],
  )

  const resendMessage = useCallback(
    async (messageId) => {
      if (isAsking) return
      setNotice(null)

      if (!accessibleDocuments.length) {
        setNotice({
          message:
            'Upload a PDF for this conversation before asking a question.',
          tone: 'warning',
        })
        return
      }

      const convId = activeConversation?.id
      if (!convId || activeConversation?.isDraft) return

      const msgs = activeConversation.messages
      const idx = msgs.findIndex((m) => m.id === messageId)
      if (idx === -1) return

      let userIdx = idx
      if (msgs[idx].role !== 'user') {
        userIdx = -1
        for (let i = idx - 1; i >= 0; i -= 1) {
          if (msgs[i].role === 'user') {
            userIdx = i
            break
          }
        }
      }
      if (userIdx === -1) return

      const promptText = msgs[userIdx].content
      const now = Date.now()
      const targetConv = conversationsRef.current.find((c) => c.id === convId)
      if (!targetConv) return
      const nextConv = {
        ...targetConv,
        updatedAt: now,
        messages: targetConv.messages.slice(0, userIdx + 1),
      }
      conversationsRef.current = conversationsRef.current.map((c) =>
        c.id === convId ? nextConv : c,
      )
      setConversations(conversationsRef.current)
      syncConversationApi(nextConv).catch(() => {})

      await fetchAndAppendAnswer(convId, promptText)
    },
    [accessibleDocuments, activeConversation, isAsking, fetchAndAppendAnswer],
  )

  const deleteMessage = useCallback(
    (messageId) => {
      const convId = activeConversation?.id
      if (!convId || activeConversation?.isDraft) return
      const targetConv = conversationsRef.current.find((c) => c.id === convId)
      if (!targetConv) return
      const nextMessages = targetConv.messages.filter((m) => m.id !== messageId)
      if (nextMessages.length === 0) {
        conversationsRef.current = conversationsRef.current.filter(
          (c) => c.id !== convId,
        )
        setConversations(conversationsRef.current)
        syncConversationApi({ ...targetConv, messages: [] }).catch(() => {})
        return
      }
      const nextConv = {
        ...targetConv,
        updatedAt: Date.now(),
        messages: nextMessages,
      }
      conversationsRef.current = conversationsRef.current.map((c) =>
        c.id === convId ? nextConv : c,
      )
      setConversations(conversationsRef.current)
      syncConversationApi(nextConv).catch(() => {})
    },
    [activeConversation],
  )

  const openAuthModal = useCallback((mode = 'register') => {
    setAuthModalMode(mode)
  }, [])

  const closeAuthModal = useCallback(() => {
    setAuthModalMode(null)
  }, [])

  const registerAccount = useCallback(async ({ name, email, password }) => {
    return registerUser({ name, email, password })
  }, [])

  const loginAccount = useCallback(async ({ email, password }) => {
    const data = await loginUser({ email, password })
    const hasWorkspaceData = Boolean(data?.has_workspace_data)
    setAuthToken(data.token)
    setTheme('light')
    setIsWorkspaceLoading(hasWorkspaceData)
    if (!hasWorkspaceData) {
      setDocuments([])
      setConversations([])
      setActiveConversationId(makeId())
    }
    setAuthSession({ user: data.user, token: data.token })
    setAuthModalMode(null)
    return data.user
  }, [])

  const logoutAccount = useCallback(() => {
    setAuthToken('')
    setIsWorkspaceLoading(false)
    setTheme('light')
    setAuthSession(null)
    Object.values(previewUrlsRef.current).forEach((u) => URL.revokeObjectURL(u))
    filesRef.current = {}
    setPreviewUrls({})
    setDocuments([])
    setConversations([])
    setActiveConversationId(makeId())
    setSelectedPdfId(null)
    setNotice(null)
    try {
      window.localStorage.removeItem(DOCS_KEY)
      window.localStorage.removeItem(CONVS_KEY)
      window.localStorage.removeItem(ACTIVE_CONV_KEY)
      window.localStorage.removeItem(AUTH_KEY)
      window.localStorage.removeItem(THEME_KEY)
    } catch {
      // Ignore
    }
  }, [])

  const value = {
    theme,
    toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    currentUser: authSession?.user ?? null,
    isAuthenticated: Boolean(authSession?.user && authSession?.token),
    isWorkspaceLoading,
    authModalMode,
    openAuthModal,
    closeAuthModal,
    registerAccount,
    loginAccount,
    logoutAccount,
    documents,
    conversations,
    activeConversation,
    activeConversationId: activeConversation?.id ?? null,
    setActiveConversationId,
    accessibleDocuments,
    hiddenPrivateCount,
    selectedPdf,
    setSelectedPdfId,
    previewUrls,
    pendingUpload,
    uploadProcess,
    dismissUploadProcess: () => setUploadProcess(null),
    pendingScopeChange,
    pendingDelete,
    isAsking,
    notice,
    dismissNotice: () => setNotice(null),
    stageUpload,
    confirmPendingUpload,
    cancelPendingUpload: () => setPendingUpload(null),
    confirmScopeChange,
    cancelScopeChange,
    confirmDeleteDocument,
    cancelDeleteDocument,
    retryIndexDocument,
    toggleDocumentScope,
    removeDocument,
    clearDocuments,
    createConversation,
    startFreshConversation,
    deleteConversation,
    sendQuestion,
    editMessage,
    resendMessage,
    deleteMessage,
  }

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  )
}
