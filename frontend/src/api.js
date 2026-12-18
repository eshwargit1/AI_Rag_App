const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

let currentToken = ''

export function setAuthToken(token) {
  currentToken = token ? String(token) : ''
}

function authHeaders(extra = {}) {
  if (!currentToken) return extra
  return { ...extra, Authorization: `Bearer ${currentToken}` }
}

async function getErrorMessage(response, fallback) {
  try {
    const data = await response.json()
    if (typeof data?.detail === 'string' && data.detail.trim()) {
      return data.detail
    }
  } catch {
    // Ignore non-JSON bodies
  }
  return fallback
}

async function apiFetch(path, options = {}, fallbackError = 'Request failed.') {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: authHeaders(options.headers ?? {}),
    })
  } catch {
    throw new Error(
      'Unable to reach the API server. Start the backend server on port 8000.',
    )
  }

  if (!response.ok) {
    const err = new Error(await getErrorMessage(response, fallbackError))
    err.status = response.status
    throw err
  }
  return response.json()
}

export function getDocumentFileUrl(docId, tokenOverride = '') {
  const token = tokenOverride || currentToken
  if (!docId || !token) return null
  return `${API_BASE}/api/documents/${encodeURIComponent(docId)}/file?token=${encodeURIComponent(token)}`
}

export async function registerUser({ name, email, password }) {
  return apiFetch(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    },
    'Unable to create account.',
  )
}

export async function loginUser({ email, password }) {
  return apiFetch(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    },
    'Invalid email or password.',
  )
}

export async function fetchWorkspace() {
  return apiFetch(
    '/api/workspace',
    { method: 'GET' },
    'Failed to load workspace from database.',
  )
}

export async function uploadPdf(
  sessionId,
  file,
  { accessScope = 'all', conversationId = null } = {},
) {
  const formData = new FormData()
  formData.append('session_id', sessionId)
  formData.append('file', file)
  formData.append('access_scope', accessScope)
  if (conversationId) {
    formData.append('conversation_id', conversationId)
  }

  return apiFetch(
    '/api/upload',
    { method: 'POST', body: formData },
    'Failed to index PDF.',
  )
}

export async function updateDocumentScopeApi(
  docId,
  { accessScope, conversationId = null },
) {
  return apiFetch(
    `/api/documents/${encodeURIComponent(docId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        access_scope: accessScope,
        conversation_id: conversationId,
      }),
    },
    'Failed to update PDF access scope.',
  )
}

export async function deleteDocumentApi(docId) {
  return apiFetch(
    `/api/documents/${encodeURIComponent(docId)}`,
    { method: 'DELETE' },
    'Failed to delete PDF.',
  )
}

export async function clearDocumentsApi() {
  return apiFetch(
    '/api/documents',
    { method: 'DELETE' },
    'Failed to clear PDFs.',
  )
}

export async function syncConversationApi(conv) {
  return apiFetch(
    `/api/conversations/${encodeURIComponent(conv.id)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: conv.title || 'New conversation',
        createdAt: conv.createdAt ?? Date.now(),
        updatedAt: conv.updatedAt ?? Date.now(),
        messages: (conv.messages ?? []).map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          sources: m.sources ?? [],
          citations: m.citations ?? [],
          isError: Boolean(m.isError),
          createdAt: m.createdAt ?? Date.now(),
        })),
      }),
    },
    'Failed to save conversation.',
  )
}

export async function deleteConversationApi(convId) {
  return apiFetch(
    `/api/conversations/${encodeURIComponent(convId)}`,
    { method: 'DELETE' },
    'Failed to delete conversation.',
  )
}

export async function askQuestion(sessionIds, question, chatHistory = []) {
  return apiFetch(
    '/api/ask',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        session_id: sessionIds.length === 1 ? sessionIds[0] : undefined,
        session_ids: sessionIds,
        question,
        chat_history: chatHistory,
      }),
    },
    'Unable to generate an answer.',
  )
}

export async function deleteSession(sessionId) {
  try {
    await fetch(`${API_BASE}/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      headers: authHeaders(),
    })
  } catch {
    // Best-effort cleanup
  }
}
