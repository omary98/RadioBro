import { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  Edit3, ArrowLeft, Link2, Eye, EyeOff,
  Download, Archive, AlertTriangle
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { Article, ArticleSection, ArticleImage, ArticleLink, ArticleAlias, Tag as TagType } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { StatusBadge } from '@/components/ui/Badge'
import { ArticleDetailSkeleton } from '@/components/ui/Skeleton'
import { ArticleReader } from '@/components/articles/ArticleReader'
import { cn } from '@/lib/utils/cn'
import { formatDate } from '@/lib/utils/format'
import toast from 'react-hot-toast'

export function ArticleDetailPage() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const [article, setArticle] = useState<Article | null>(null)
  const [sections, setSections] = useState<ArticleSection[]>([])
  const [images, setImages] = useState<ArticleImage[]>([])
  const [links, setLinks] = useState<ArticleLink[]>([])
  const [aliases, setAliases] = useState<ArticleAlias[]>([])
  const [tags, setTags] = useState<TagType[]>([])
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [showLabels, setShowLabels] = useState(true)
  const [showVerification, setShowVerification] = useState(false)
  const [activeTocId] = useState<string>('')
  const contentRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!slug || !user) return
    loadArticle()
  }, [slug, user])

  async function loadArticle() {
    setLoading(true)
    try {
      const { data: articleData } = await supabase
        .from('articles')
        .select('*, article_types(*)')
        .eq('slug', slug!)
        .eq('user_id', user!.id)
        .single()

      if (!articleData) { navigate('/articles'); return }
      setArticle(articleData)

      const [sectionsRes, imagesRes, linksRes, aliasesRes, tagsRes] = await Promise.all([
        supabase
          .from('article_sections')
          .select('*, article_blocks(*, block_citations(*, source_books(title, abbreviation, edition, year)))')
          .eq('article_id', articleData.id)
          .order('order_index'),
        supabase.from('article_images').select('*').eq('article_id', articleData.id).order('order_index'),
        supabase
          .from('article_links')
          .select('*, target_article:articles!article_links_target_article_id_fkey(id, title, slug, article_type_slug)')
          .eq('source_article_id', articleData.id),
        supabase.from('article_aliases').select('*').eq('article_id', articleData.id),
        supabase.from('article_tags').select('tags(*)').eq('article_id', articleData.id),
      ])

      if (sectionsRes.data) {
        const sorted = sectionsRes.data.map(s => ({
          ...s,
          article_blocks: [...(s.article_blocks || [])].sort((a, b) => a.order_index - b.order_index),
        }))
        setSections(sorted)
      }
      if (imagesRes.data) {
        setImages(imagesRes.data)
        // Load image URLs from storage
        const urls: Record<string, string> = {}
        await Promise.all(imagesRes.data.map(async img => {
          const { data } = supabase.storage.from('article-images').getPublicUrl(img.storage_path)
          if (data?.publicUrl) urls[img.id] = data.publicUrl
        }))
        setImageUrls(urls)
      }
      if (linksRes.data) setLinks(linksRes.data)
      if (aliasesRes.data) setAliases(aliasesRes.data)
      if (tagsRes.data) {
        const tagList = tagsRes.data.map(at => at.tags).filter(Boolean).flat() as TagType[]
        setTags(tagList)
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleStatusChange(newStatus: Article['status']) {
    if (!article) return
    const { error } = await supabase
      .from('articles')
      .update({ status: newStatus })
      .eq('id', article.id)
    if (error) { toast.error('Failed to update status'); return }
    setArticle(a => a ? { ...a, status: newStatus } : a)
    toast.success(`Article ${newStatus}`)
  }

  async function exportMarkdown() {
    if (!article) return
    const lines: string[] = [`# ${article.title}\n`]
    if (article.summary) lines.push(`> ${article.summary}\n`)
    lines.push(`**Type:** ${article.article_type_slug || '—'} | **Status:** ${article.status}\n`)

    const topLevel = sections.filter(s => !s.parent_section_id).sort((a, b) => a.order_index - b.order_index)
    for (const section of topLevel) {
      lines.push(`\n## ${section.title}\n`)
      const blocks = (section.article_blocks || []).sort((a, b) => a.order_index - b.order_index)
      for (const block of blocks) {
        if (block.block_type === 'bullet') lines.push(`- ${block.content}`)
        else if (block.block_type === 'paragraph') lines.push(block.content)
        else if (block.block_type === 'heading') lines.push(`\n### ${block.content}\n`)
      }
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `${article.slug}.md`; a.click()
    URL.revokeObjectURL(url)
    toast.success('Exported as Markdown')
  }

  async function exportJson() {
    if (!article) return
    const payload = {
      article,
      sections: sections.map(s => ({
        ...s,
        article_blocks: (s.article_blocks || []).sort((a, b) => a.order_index - b.order_index),
      })),
      images,
      links,
      aliases,
      tags,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = `${article.slug}.json`; a.click()
    URL.revokeObjectURL(url)
    toast.success('Exported as JSON')
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-white">
        <div className="h-14 border-b border-slate-200 bg-white" />
        <div className="p-8"><ArticleDetailSkeleton /></div>
      </div>
    )
  }

  if (!article) return null

  const topLevelSections = sections.filter(s => !s.parent_section_id).sort((a, b) => a.order_index - b.order_index)
  const articleType = article.article_types as { name?: string; color?: string } | undefined

  return (
    <div className="min-h-screen bg-white">
      {/* Top bar */}
      <div className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="flex items-center gap-3 px-6 h-14">
          <button
            onClick={() => navigate('/articles')}
            className="text-slate-400 hover:text-slate-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-sm font-semibold text-slate-900 truncate">{article.title}</h1>
              <StatusBadge status={article.status} />
              {article.emergency_relevance && (
                <span className="text-[10px] bg-red-600 text-white px-1.5 py-0.5 rounded font-bold uppercase">Emergency</span>
              )}
            </div>
            <p className="text-xs text-slate-400">{articleType?.name || article.article_type_slug}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowLabels(v => !v)}
              className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1"
              title="Toggle labels"
            >
              {showLabels ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
            <Button variant="secondary" size="sm" onClick={exportMarkdown} icon={<Download className="w-3.5 h-3.5" />}>
              MD
            </Button>
            <Button variant="secondary" size="sm" onClick={exportJson} icon={<Download className="w-3.5 h-3.5" />}>
              JSON
            </Button>
            <Button size="sm" onClick={() => navigate(`/articles/${slug}/edit`)} icon={<Edit3 className="w-3.5 h-3.5" />}>
              Edit
            </Button>
          </div>
        </div>
      </div>

      {/* Three-column layout */}
      <div className="flex min-h-[calc(100vh-56px)]">
        {/* TOC sidebar */}
        <aside className="hidden xl:block w-52 shrink-0 border-r border-slate-100">
          <div className="sticky top-14 py-4 px-3 space-y-0.5 overflow-y-auto max-h-[calc(100vh-56px)]">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 px-2 mb-2">Contents</p>
            {topLevelSections.map(s => (
              <button
                key={s.id}
                onClick={() => {
                  document.getElementById(`section-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }}
                className={cn(
                  'w-full text-left px-2 py-1 rounded text-xs transition-colors',
                  activeTocId === s.id
                    ? 'bg-slate-100 text-slate-800 font-medium'
                    : 'text-slate-500 hover:text-slate-700 hover:bg-slate-50'
                )}
              >
                {s.title}
              </button>
            ))}
          </div>
        </aside>

        {/* Main article content */}
        <div ref={contentRef} className="flex-1 min-w-0 px-8 py-6 max-w-3xl">
          {/* Article meta */}
          {article.summary && (
            <p className="text-sm text-slate-600 mb-6 pb-6 border-b border-slate-100 leading-relaxed">
              {article.summary}
            </p>
          )}

          {/* Reader */}
          <ArticleReader
            article={article}
            sections={sections}
            images={images}
            showLabels={showLabels}
            showVerification={showVerification}
            imageUrls={imageUrls}
          />
        </div>

        {/* Right sidebar: metadata */}
        <aside className="hidden lg:block w-56 shrink-0 border-l border-slate-100">
          <div className="sticky top-14 py-4 px-3 space-y-5 overflow-y-auto max-h-[calc(100vh-56px)]">

            {/* Status management */}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-2">Status</p>
              <div className="space-y-1">
                {(['draft', 'review', 'published', 'archived'] as const).map(s => (
                  <button
                    key={s}
                    onClick={() => handleStatusChange(s)}
                    className={cn(
                      'w-full text-left px-2 py-1.5 rounded text-xs capitalize transition-colors',
                      article.status === s
                        ? 'bg-slate-900 text-white font-medium'
                        : 'text-slate-500 hover:bg-slate-100'
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Meta */}
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-2">Meta</p>
              <div className="space-y-1 text-xs text-slate-500">
                {article.system && <p>System: <span className="text-slate-700">{article.system}</span></p>}
                {article.region && <p>Region: <span className="text-slate-700">{article.region}</span></p>}
                {article.emergency_relevance && <p className="text-red-600 font-medium">Emergency</p>}
                {article.pediatric_relevance && <p className="text-pink-600">Pediatric</p>}
                <p>Updated: {formatDate(article.updated_at)}</p>
              </div>
            </div>

            {/* Aliases */}
            {aliases.length > 0 && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-2">Aliases</p>
                <div className="flex flex-wrap gap-1">
                  {aliases.map(a => (
                    <span key={a.id} className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                      {a.alias}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Tags */}
            {tags.length > 0 && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-2">Tags</p>
                <div className="flex flex-wrap gap-1">
                  {tags.map(t => (
                    <span key={t.id} className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                      {t.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Related articles */}
            {links.length > 0 && (
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-2">Related</p>
                <div className="space-y-1">
                  {links.map(link => {
                    const target = link.target_article as { title: string; slug: string } | undefined
                    if (!target) return null
                    return (
                      <Link
                        key={link.id}
                        to={`/articles/${target.slug}`}
                        className="flex items-center gap-1 text-xs text-teal-700 hover:underline"
                      >
                        <Link2 className="w-3 h-3" />
                        <span className="truncate">{target.title}</span>
                      </Link>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="space-y-1 pt-2 border-t border-slate-100">
              <button
                onClick={() => setShowVerification(v => !v)}
                className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1"
              >
                <AlertTriangle className="w-3 h-3" />
                {showVerification ? 'Hide' : 'Show'} verification
              </button>
              <button
                onClick={() => handleStatusChange('archived')}
                className="text-xs text-slate-400 hover:text-slate-600 flex items-center gap-1"
              >
                <Archive className="w-3 h-3" />
                Archive
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  )
}
