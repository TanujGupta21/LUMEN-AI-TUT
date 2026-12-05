import { lazy, Suspense, useEffect, useState } from 'react'
import { Toaster } from 'react-hot-toast'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/layouts/AppLayout'
import { ensureGuestStudent, getStoredStudent } from '@/lib/api'
import { NotFoundPage } from '@/pages/PlaceholderPage'

const AiTutorPage = lazy(() =>
  import('@/pages/AiTutorPage').then((module) => ({ default: module.AiTutorPage })),
)
const DashboardPage = lazy(() =>
  import('@/pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
)
const DesignSystemPage = lazy(() =>
  import('@/pages/DesignSystemPage').then((module) => ({ default: module.DesignSystemPage })),
)
const HomePage = lazy(() =>
  import('@/pages/HomePage').then((module) => ({ default: module.HomePage })),
)
const LoginPage = lazy(() =>
  import('@/pages/LoginPage').then((module) => ({ default: module.LoginPage })),
)
const MaterialsPage = lazy(() =>
  import('@/pages/MaterialsPage').then((module) => ({ default: module.MaterialsPage })),
)
const PracticeQuizPage = lazy(() =>
  import('@/pages/PracticeQuizPage').then((module) => ({ default: module.PracticeQuizPage })),
)

function PageLoadingFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div className="flex items-center gap-3 text-sm text-[#4B6858]" role="status">
        <span
          aria-hidden="true"
          className="h-5 w-5 animate-spin rounded-full border-2 border-[#10855B] border-t-transparent"
        />
        Loading your Lumen workspace...
      </div>
    </div>
  )
}

function RequireStudent({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState<boolean>(() => Boolean(getStoredStudent()))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (getStoredStudent()) {
      setReady(true)
      return
    }
    let cancelled = false
    ensureGuestStudent()
      .then(() => {
        if (!cancelled) setReady(true)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (failed) {
    return <Navigate to="/login" replace />
  }
  if (!ready) {
    return <PageLoadingFallback />
  }
  return <>{children}</>
}

export function App() {
  return (
    <BrowserRouter>
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: '#FFFFFF',
            color: '#0F2419',
            border: '1px solid #D3E4D9',
            borderRadius: '12px',
            fontSize: '14px',
            boxShadow: '0 10px 25px -8px rgba(15, 36, 25, 0.12)',
          },
        }}
      />

      <Suspense fallback={<PageLoadingFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />

          <Route
            element={
              <RequireStudent>
                <AppLayout />
              </RequireStudent>
            }
          >
            <Route path="/upload" element={<MaterialsPage />} />
            <Route path="/materials" element={<Navigate to="/upload" replace />} />

            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/knowledge-map" element={<Navigate to="/dashboard" replace />} />

            <Route path="/quiz" element={<PracticeQuizPage />} />
            <Route path="/practice-quiz" element={<Navigate to="/quiz" replace />} />

            <Route path="/tutor" element={<AiTutorPage />} />
            <Route path="/ai-tutor" element={<Navigate to="/tutor" replace />} />

            <Route path="/plan" element={<Navigate to="/dashboard" replace />} />
            <Route path="/study-plan" element={<Navigate to="/dashboard" replace />} />

            <Route path="/design-system" element={<DesignSystemPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}

export default App
