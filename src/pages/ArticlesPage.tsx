import { useEffect, useState, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, Search, FileText } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { Article, ArticleType, ArticleStatus } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { StatusBadge } from '@/components/ui/Badge'
import { ArticleListSkeleton } from '@/components/ui/Skeleton'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { formatRelative } from '@/lib/utils/format'

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'review', label: 'In Review' },
  { value: 'published', label: 'Published' },
  { value: 'archived', label: 'Archived' },
]

export function ArticlesPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuthStore()
  const [articles, setArticles] = useState<Article[]>([])
  const [articleTypes, setArticleTypes] = useState<ArticleType[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState(searchParams.get('q') || '')
  const [status, setStatus] = useState<ArticleStatus | ''>(
    (searchParams.get('status') as ArticleStatus) || ''
  )
  const [typeFilter, setTypeFilter] = useState(searchParams.get('type') || '')
  const [sortBy, setSortBy] = useState('updated_at')

  useEffect(() => {
    supabase.from('article_types').select('*').eq('user_id', user!.id).order('name').then(({ data }) => {
      if (data) setArticleTypes(data)
    })
  }, [user])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      let q = supabase
        .from('articles')
        .select('*, article_types(name, color, icon), article_aliases(alias, alias_type)')
        .eq('user_id', user!.id)
        .order(sortBy, { ascending: false })
        .limit(100)

      if (status) q = q.eq('status', status)
      if (typeFilter) q = q.eq('article_type_slug', typeFilter)

      const { data } = await q
      let results = data || []

      if (query.trim()) {
        const q2 = query.trim().toLowerCase()
        results = results.filter(a =>
          a.title.toLowerCase().includes(q2) ||
          a.summary?.toLowerCase().includes(q2) ||
          (a.article_aliases as { alias: string }[] | undefined)?.some(al => al.alias.toLowerCase().includes(q2))
        )
      }

      setArticles(results)
    } finally {
      setLoading(false)
    }
  }, [user, query, status, typeFilter, sortBy])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    const params: Record<string, string> = {}
    if (query) params.q = query
    if (status) params.status = status
    if (typeFilter) params.type = typeFilter
    setSearchParams(params, { replace: true })
  }, [query, status, typeFilter])

  const typeOptions = [
    { value: '', label: 'All types' },
    ...articleTypes.map(t => ({ value: t.slug, label: t.name })),
  ]

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Articles"
        description={`${articles.length} article${articles.length !== 1 ? 's' : ''} found`}
        actions={
          <Button onClick={() => navigate('/articles/new')} icon={<Plus className="w-4 h-4" />}>
            New Article
          </Button>
        }
      />

      <div className="p-6 space-y-4 max-w-5xl">
        {/* Filters */}
        <div className="flex flex-wrap gap-3">
          <Input
            placeholder="Search by title or alias…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            leadingIcon={<Search className="w-4 h-4" />}
            className="max-w-xs"
          />
          <Select
            options={STATUS_OPTIONS}
            value={status}
            onChange={e => setStatus(e.target.value as ArticleStatus | '')}
            className="w-40"
          />
          <Select
            options={typeOptions}
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
            className="w-44"
          />
          <Select
            options={[
              { value: 'updated_at', label: 'Recently updated' },
              { value: 'created_at', label: 'Recently created' },
              { value: 'title', label: 'Title A–Z' },
            ]}
            value={sortBy}
            onChange={e => setSortBy(e.target.value)}
            className="w-44"
          />
        </div>

        {/* List */}
        {loading ? (
          <ArticleListSkeleton />
        ) : articles.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-6 h-6" />}
            title="No articles found"
            description={query || status || typeFilter
              ? 'Try adjusting your filters.'
              : 'Create your first article to get started.'}
            action={
              !query && !status && !typeFilter ? (
                <Button size="sm" onClick={() => navigate('/articles/new')} icon={<Plus className="w-4 h-4" />}>
                  New Article
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-1.5">
            {articles.map(article => {
              const type = article.article_types as { name?: string; color?: string } | undefined
              const aliases = article.article_aliases as { alias: string }[] | undefined
              return (
                <div
                  key={article.id}
                  onClick={() => navigate(`/articles/${article.slug}`)}
                  className="flex items-center gap-3 p-3.5 bg-white rounded-lg border border-slate-200 hover:border-slate-300 hover:shadow-sm cursor-pointer transition-all group"
                >
                  <div
                    className="w-1.5 h-8 rounded-full shrink-0"
                    style={{ backgroundColor: type?.color || '#94a3b8' }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-slate-800">{article.title}</p>
                      {article.emergency_relevance && (
                        <span className="text-[10px] bg-red-600 text-white px-1 py-0.5 rounded font-semibold uppercase">Emergency</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-xs text-slate-400">{type?.name || article.article_type_slug || '—'}</span>
                      {article.system && <span className="text-xs text-slate-400">· {article.system}</span>}
                      {aliases && aliases.length > 0 && (
                        <span className="text-xs text-slate-400">· {aliases[0].alias}{aliases.length > 1 ? ` +${aliases.length - 1}` : ''}</span>
                      )}
                      <span className="text-xs text-slate-300">· {formatRelative(article.updated_at)}</span>
                    </div>
                    {article.summary && (
                      <p className="text-xs text-slate-500 mt-0.5 truncate">{article.summary}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={article.status} />
                    <Button
                      variant="ghost"
                      size="xs"
                      className="opacity-0 group-hover:opacity-100"
                      onClick={e => { e.stopPropagation(); navigate(`/articles/${article.slug}/edit`) }}
                    >
                      Edit
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
