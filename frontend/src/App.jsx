import { useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import AuthModal from './components/AuthModal'
import ConfirmDeleteModal from './components/ConfirmDeleteModal'
import ConfirmPublicModal from './components/ConfirmPublicModal'
import UploadProcessPopup from './components/UploadProcessPopup'
import UploadScopeModal from './components/UploadScopeModal'
import { WorkspaceProvider } from './context/WorkspaceContext.jsx'
import { useWorkspace } from './context/useWorkspace'
import ChatPage from './pages/ChatPage'
import ConversationsPage from './pages/ConversationsPage'
import DashboardPage from './pages/DashboardPage'
import HomePage from './pages/HomePage'
import PdfLibraryPage from './pages/PdfLibraryPage'
import PdfUploadPage from './pages/PdfUploadPage'

const TITLES = {
  '/': 'PDFture.chat AI',
  '/dashboard': 'PDFture.chat AI - Dashboard',
  '/upload': 'PDFture.chat AI - PDF Upload',
  '/chat': 'PDFture.chat AI - Chat',
  '/conversations': 'PDFture.chat AI - Conversations',
  '/library': 'PDFture.chat AI - PDF Library',
}

function TitleSync() {
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = TITLES[pathname] ?? 'PDFture.chat AI'
  }, [pathname])
  return null
}

function RequireAuth({ children }) {
  const { isAuthenticated } = useWorkspace()
  if (!isAuthenticated) {
    return <Navigate to="/" replace />
  }
  return children
}

function ModalHost() {
  const { pendingUpload, pendingScopeChange, uploadProcess, authModalMode } =
    useWorkspace()
  return (
    <>
      <UploadScopeModal
        key={pendingUpload?.map((f) => f.id).join(',') ?? 'closed'}
      />
      <ConfirmPublicModal
        key={pendingScopeChange?.doc.id ?? 'scope-closed'}
      />
      <ConfirmDeleteModal />
      <UploadProcessPopup key={uploadProcess?.id ?? 'process-closed'} />
      <AuthModal key={authModalMode ?? 'auth-closed'} />
    </>
  )
}

export default function App() {
  return (
    <WorkspaceProvider>
      <TitleSync />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/upload" element={<PdfUploadPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/conversations" element={<ConversationsPage />} />
          <Route path="/library" element={<PdfLibraryPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <ModalHost />
    </WorkspaceProvider>
  )
}
