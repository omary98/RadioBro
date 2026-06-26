import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/pages/LoginPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { ArticlesPage } from '@/pages/ArticlesPage'
import { ArticleDetailPage } from '@/pages/ArticleDetailPage'
import { ArticleEditorPage } from '@/pages/ArticleEditorPage'
import { SourcesPage } from '@/pages/SourcesPage'
import { IngestionPage } from '@/pages/IngestionPage'
import { ReviewPage } from '@/pages/ReviewPage'
import { SearchPage } from '@/pages/SearchPage'
import { TagsPage } from '@/pages/TagsPage'
import { TemplatesPage } from '@/pages/TemplatesPage'
import { ImagesPage } from '@/pages/ImagesPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/store/authStore'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuthStore()

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-slate-500">Loading…</p>
        </div>
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />
  return <>{children}</>
}

function AuthInit({ children }: { children: React.ReactNode }) {
  useAuth()
  return <>{children}</>
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthInit>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <RequireAuth>
                  <AppLayout />
                </RequireAuth>
              }
            >
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="articles" element={<ArticlesPage />} />
              <Route path="articles/new" element={<ArticleEditorPage />} />
              <Route path="articles/:slug" element={<ArticleDetailPage />} />
              <Route path="articles/:slug/edit" element={<ArticleEditorPage />} />
              <Route path="search" element={<SearchPage />} />
              <Route path="sources" element={<SourcesPage />} />
              <Route path="sources/new" element={<SourcesPage />} />
              <Route path="ingestion" element={<IngestionPage />} />
              <Route path="review" element={<ReviewPage />} />
              <Route path="images" element={<ImagesPage />} />
              <Route path="tags" element={<TagsPage />} />
              <Route path="templates" element={<TemplatesPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </AuthInit>

        <Toaster
          position="bottom-right"
          toastOptions={{
            style: {
              background: '#1e293b',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '13px',
            },
            success: { iconTheme: { primary: '#14b8a6', secondary: '#f8fafc' } },
            error: { iconTheme: { primary: '#ef4444', secondary: '#f8fafc' } },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  )
}
