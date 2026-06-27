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
import { OcrLabPage } from '@/pages/OcrLabPage'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/store/authStore'
import { isSupabaseConfigured } from '@/lib/supabase/client'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

function MissingEnvScreen() {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-white rounded-xl border border-red-200 shadow-sm p-8 text-center space-y-4">
        <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto">
          <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M12 3a9 9 0 110 18A9 9 0 0112 3z" />
          </svg>
        </div>
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Missing Configuration</h1>
          <p className="text-sm text-slate-500 mt-1">
            Supabase environment variables are not set.
          </p>
        </div>
        <div className="text-left bg-slate-900 rounded-lg p-4 text-xs font-mono text-slate-200 space-y-1">
          <p className="text-slate-400"># Create a <span className="text-white">.env</span> file in the project root:</p>
          <p>VITE_SUPABASE_URL=<span className="text-teal-400">https://your-project.supabase.co</span></p>
          <p>VITE_SUPABASE_ANON_KEY=<span className="text-teal-400">your-anon-public-key</span></p>
        </div>
        <p className="text-xs text-slate-400">
          Find these in your Supabase project → Settings → API.
          Then restart <code className="bg-slate-100 px-1 rounded">npm run dev</code>.
        </p>
      </div>
    </div>
  )
}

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
  if (!isSupabaseConfigured) {
    return <MissingEnvScreen />
  }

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
              <Route path="ocr-lab" element={<OcrLabPage />} />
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
            duration: 4000,
            style: {
              background: '#1e293b',
              color: '#f8fafc',
              borderRadius: '8px',
              fontSize: '13px',
            },
            success: { iconTheme: { primary: '#14b8a6', secondary: '#f8fafc' } },
            error:   { iconTheme: { primary: '#ef4444', secondary: '#f8fafc' }, duration: 6000 },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  )
}
