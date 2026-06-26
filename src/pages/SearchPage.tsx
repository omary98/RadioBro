import { useEffect, useState, useCallback } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { ArticleType } from '@/types/database'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { StatusBadge } from '@/components/ui/Badge'
import { ArticleListSkeleton } from '@/components/ui/Skeleton'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'

interface SearchResult {
  id: string
  title: string
  slug: string
  article_type_slug: string | null
  status: string
  summary: string | null
  system: string | null
  region: string | null
  pediatric_relevance: boolean
  emergency_relevance: boolean
  updated_at: string
  rank: number
  match_type: string
}

export function SearchPage() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') || '')
  const [status, setStatus] = useState(searchParams.get('status') || '')
  const [typeFilter, setTypeFilter] = useState(searchParams.get('type') || '')
  const [emergency, setEmergency] = useState(searchParams.get('emergency') === 'true')
  const [region, setRegion] = useState(searchParams.get('region') || '')
  const [adult, setAdult] = useState<boolean | null>(
    searchParams.get('adult') === 'true' ? true : searchParams.get('adult') === 'false' ? false : null
  )
  const [results, setResults] = useState<SearchResult[]>([])
  const [loading, setLoading] = useState(false)
  const [articleTypes, setArticleTypes] = useState<ArticleType[]>([])
  const [searched, setSearched] = useState(false)

  useEffect(() => {
    supabase.from('article_types').select('*').eq('user_id', user!.id).order('name').then(({ data }) => {
      if (data) setArticleTypes(data)
    })
    if (searchParams.get('q')) doSearch(searchParams.get('q') || '')
  }, [])

  const doSearch = useCallback(async (q?: string) => {
    const searchQ = q ?? query
    setLoading(true)
    setSearched(true)
    try {
      const { data, error } = await supabase.rpc('search_articles', {
        p_user_id: user!.id,
        p_query: searchQ.trim() || null,
        p_status: status || null,
        p_article_type_slug: typeFilter || null,
        p_emergency: emergency || null,
        p_region: region || null,
        p_adult: adult,
        p_limit: 50,
        p_offset: 0,
      })
      if (!error && data) setResults(data as SearchResult[])
      else {
        // Fallback client-side search
        let q2 = supabase
          .from('articles')
          .select('*, article_types(name, color)')
          .eq('user_id', user!.id)
          .order('updated_at', { ascending: false })
          .limit(50)
        if (status) q2 = q2.eq('status', status)
        if (typeFilter) q2 = q2.eq('article_type_slug', typeFilter)
        if (emergency) q2 = q2.eq('emergency_relevance', true)
        if (region) q2 = q2.eq('region', region)
        if (adult !== null) q2 = q2.eq('pediatric_relevance', !adult)
        const { data: fallback } = await q2
        let filtered = fallback || []
        if (searchQ.trim()) {
          const sq = searchQ.trim().toLowerCase()
          filtered = filtered.filter(a =>
            a.title.toLowerCase().includes(sq) ||
            a.summary?.toLowerCase().includes(sq) ||
            a.system?.toLowerCase().includes(sq)
          )
        }
        setResults(filtered.map(a => ({
          ...a,
          rank: 1,
          match_type: 'article',
        })) as SearchResult[])
      }
    } finally {
      setLoading(false)
    }
  }, [query, status, typeFilter, emergency, region, adult, user])

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    const params: Record<string, string> = {}
    if (query) params.q = query
    if (status) params.status = status
    if (typeFilter) params.type = typeFilter
    if (emergency) params.emergency = 'true'
    if (region) params.region = region
    if (adult !== null) params.adult = String(adult)
    setSearchParams(params, { replace: true })
    doSearch()
  }

  const typeOptions = [
    { value: '', label: 'All types' },
    ...articleTypes.map(t => ({ value: t.slug, label: t.name })),
  ]

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Search"
        description="Search by title, alias, abbreviation, tag, system, or emergency status"
      />

      <div className="p-6 space-y-5 max-w-4xl">
        <form onSubmit={handleSearch} className="space-y-3">
          <Input
            placeholder="Search by title, alias, abbreviation, symptom…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            leadingIcon={<Search className="w-4 h-4" />}
            className="h-10 text-base max-w-xl"
          />

          <div className="flex flex-wrap gap-3 items-center">
            <Select
              options={[{ value: '', label: 'All statuses' }, { value: 'draft', label: 'Draft' }, { value: 'review', label: 'Review' }, { value: 'published', label: 'Published' }]}
              value={status}
              onChange={e => setStatus(e.target.value)}
              className="w-36"
            />
            <Select
              options={typeOptions}
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              className="w-44"
            />
            <Select
              options={[
                { value: '', label: 'All regions' },
                { value: 'Head & Neck', label: 'Head & Neck' },
                { value: 'Chest', label: 'Chest' },
                { value: 'Abdomen', label: 'Abdomen' },
                { value: 'Pelvis', label: 'Pelvis' },
                { value: 'Spine', label: 'Spine' },
                { value: 'Musculoskeletal', label: 'Musculoskeletal' },
                { value: 'Breast', label: 'Breast' },
                { value: 'Vascular', label: 'Vascular' },
                { value: 'Interventional', label: 'Interventional' },
              ]}
              value={region}
              onChange={e => setRegion(e.target.value)}
              className="w-44"
            />
            <Select
              options={[
                { value: '', label: 'Adult & Pediatric' },
                { value: 'true', label: 'Adult only' },
                { value: 'false', label: 'Pediatric only' },
              ]}
              value={adult === null ? '' : String(adult)}
              onChange={e => setAdult(e.target.value === '' ? null : e.target.value === 'true')}
              className="w-40"
            />
            <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={emergency}
                onChange={e => setEmergency(e.target.checked)}
                className="w-4 h-4"
              />
              Emergency only
            </label>
            {(query || status || typeFilter || emergency || region || adult !== null) && (
              <button
                type="button"
                onClick={() => { setQuery(''); setStatus(''); setTypeFilter(''); setEmergency(false); setRegion(''); setAdult(null) }}
                className="flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" /> Clear filters
              </button>
            )}
            <button type="submit" className="px-4 py-2 bg-slate-900 text-white text-sm font-medium rounded-md hover:bg-slate-800 transition-colors">
              Search
            </button>
          </div>
        </form>

        {loading ? (
          <ArticleListSkeleton />
        ) : !searched ? (
          <div className="text-center py-12 text-sm text-slate-400">
            Enter a search term to find articles, aliases, and signs.
          </div>
        ) : results.length === 0 ? (
          <EmptyState
            icon={<Search className="w-6 h-6" />}
            title="No results found"
            description="Try different search terms, check aliases, or remove filters."
          />
        ) : (
          <div className="space-y-1.5">
            <p className="text-xs text-slate-400">{results.length} result{results.length !== 1 ? 's' : ''}</p>
            {results.map(result => {
              const type = articleTypes.find(t => t.slug === result.article_type_slug)
              return (
                <div
                  key={result.id}
                  onClick={() => navigate(`/articles/${result.slug}`)}
                  className="flex items-start gap-3 p-3.5 bg-white rounded-lg border border-slate-200 hover:border-slate-300 hover:shadow-sm cursor-pointer transition-all"
                >
                  <div
                    className="w-1.5 h-8 rounded-full shrink-0 mt-0.5"
                    style={{ backgroundColor: type?.color || '#94a3b8' }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-slate-800">{result.title}</p>
                      {result.emergency_relevance && (
                        <span className="text-[10px] bg-red-600 text-white px-1 py-0.5 rounded font-bold uppercase">Emergency</span>
                      )}
                      {result.match_type === 'alias' && (
                        <span className="text-[10px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded border border-blue-200">via alias</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                      {type && <span>{type.name}</span>}
                      {result.system && <span>· {result.system}</span>}
                      {result.region && <span>· {result.region}</span>}
                    </div>
                    {result.summary && (
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{result.summary}</p>
                    )}
                  </div>
                  <StatusBadge status={result.status as 'draft' | 'review' | 'published' | 'archived'} />
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
