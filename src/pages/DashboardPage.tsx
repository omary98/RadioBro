import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  FileText, BookOpen, AlertTriangle, CheckCircle2,
  Clock, Edit3, Plus, Search, TrendingUp, GitMerge, Copy
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { DashboardStats, Article } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Skeleton } from '@/components/ui/Skeleton'
import { StatusBadge } from '@/components/ui/Badge'
import { formatRelative } from '@/lib/utils/format'
import { PageHeader } from '@/components/layout/PageHeader'
import { Input } from '@/components/ui/Input'

interface StatCardProps {
  label: string
  value: number | string
  icon: React.ReactNode
  accent?: string
  onClick?: () => void
}

function StatCard({ label, value, icon, accent = 'text-slate-600', onClick }: StatCardProps) {
  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-lg border border-slate-200 p-4 ${onClick ? 'cursor-pointer hover:border-slate-300 hover:shadow-sm transition-all' : ''}`}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs text-slate-500 font-medium uppercase tracking-wide">{label}</p>
          <p className={`text-2xl font-semibold mt-1 ${accent}`}>{value}</p>
        </div>
        <div className={`${accent} opacity-60`}>{icon}</div>
      </div>
    </div>
  )
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [recent, setRecent] = useState<Article[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => {
    if (!user) return
    loadDashboard()
  }, [user])

  async function loadDashboard() {
    setLoading(true)
    try {
      const [statsRes, recentRes] = await Promise.all([
        supabase.rpc('get_dashboard_stats', { p_user_id: user!.id }),
        supabase
          .from('articles')
          .select('*, article_types(name, color, icon)')
          .eq('user_id', user!.id)
          .order('updated_at', { ascending: false })
          .limit(8),
      ])
      if (statsRes.data) setStats(statsRes.data as DashboardStats)
      if (recentRes.data) setRecent(recentRes.data)
    } finally {
      setLoading(false)
    }
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (searchQuery.trim()) navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`)
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Dashboard"
        description="Overview of your radiology knowledge database"
        actions={
          <Button onClick={() => navigate('/articles/new')} icon={<Plus className="w-4 h-4" />}>
            New Article
          </Button>
        }
      />

      <div className="p-6 space-y-6 max-w-6xl">
        {/* Quick search */}
        <form onSubmit={handleSearch}>
          <Input
            placeholder="Quick search — article title, alias, abbreviation…"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            leadingIcon={<Search className="w-4 h-4" />}
            className="max-w-xl h-10 text-base"
          />
        </form>

        {/* Stats grid */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-lg" />
            ))}
          </div>
        ) : stats ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              <StatCard
                label="Total Articles"
                value={stats.total_articles}
                icon={<FileText className="w-5 h-5" />}
                onClick={() => navigate('/articles')}
              />
              <StatCard
                label="Draft"
                value={stats.draft_articles}
                icon={<Edit3 className="w-5 h-5" />}
                accent="text-slate-500"
                onClick={() => navigate('/articles?status=draft')}
              />
              <StatCard
                label="In Review"
                value={stats.review_articles}
                icon={<Clock className="w-5 h-5" />}
                accent="text-amber-600"
                onClick={() => navigate('/articles?status=review')}
              />
              <StatCard
                label="Published"
                value={stats.published_articles}
                icon={<CheckCircle2 className="w-5 h-5" />}
                accent="text-teal-700"
                onClick={() => navigate('/articles?status=published')}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              <StatCard
                label="Source Books"
                value={stats.source_books}
                icon={<BookOpen className="w-5 h-5" />}
                onClick={() => navigate('/sources')}
              />
              <StatCard
                label="Needs Review"
                value={stats.needs_review_blocks}
                icon={<TrendingUp className="w-5 h-5" />}
                accent={stats.needs_review_blocks > 0 ? 'text-amber-600' : 'text-slate-600'}
                onClick={() => navigate('/review')}
              />
              <StatCard
                label="Conflicts"
                value={stats.unresolved_conflicts}
                icon={<AlertTriangle className="w-5 h-5" />}
                accent={stats.unresolved_conflicts > 0 ? 'text-red-600' : 'text-slate-600'}
                onClick={() => navigate('/review?tab=conflicts')}
              />
              <StatCard
                label="Duplicates"
                value={stats.duplicate_candidates}
                icon={<Copy className="w-5 h-5" />}
                accent={stats.duplicate_candidates > 0 ? 'text-orange-600' : 'text-slate-600'}
                onClick={() => navigate('/review?tab=duplicates')}
              />
            </div>
          </>
        ) : null}

        {/* Quick actions */}
        <div>
          <h2 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">Quick Actions</h2>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => navigate('/articles/new')} icon={<Plus className="w-3.5 h-3.5" />}>
              New Article
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/sources/new')} icon={<BookOpen className="w-3.5 h-3.5" />}>
              Add Source Book
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/ingestion')} icon={<GitMerge className="w-3.5 h-3.5" />}>
              Ingestion Workspace
            </Button>
            <Button variant="secondary" size="sm" onClick={() => navigate('/review')} icon={<AlertTriangle className="w-3.5 h-3.5" />}>
              Review Center
            </Button>
          </div>
        </div>

        {/* Recently edited */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-slate-600 uppercase tracking-wide">Recently Edited</h2>
            <button onClick={() => navigate('/articles')} className="text-xs text-teal-700 hover:underline">
              View all
            </button>
          </div>

          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-14 rounded-lg" />
              ))}
            </div>
          ) : recent.length === 0 ? (
            <div className="text-center py-10 bg-white rounded-lg border border-slate-200">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">No articles yet.</p>
              <Button
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => navigate('/articles/new')}
              >
                Create your first article
              </Button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {recent.map(article => (
                <div
                  key={article.id}
                  onClick={() => navigate(`/articles/${article.slug}`)}
                  className="flex items-center gap-3 p-3 bg-white rounded-lg border border-slate-200 hover:border-slate-300 hover:shadow-sm cursor-pointer transition-all"
                >
                  <div
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: (article.article_types as { color?: string } | undefined)?.color || '#94a3b8' }}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{article.title}</p>
                    <p className="text-xs text-slate-400">
                      {(article.article_types as { name?: string } | undefined)?.name || article.article_type_slug || '—'}
                      {' · '}
                      {formatRelative(article.updated_at)}
                    </p>
                  </div>
                  <StatusBadge status={article.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
