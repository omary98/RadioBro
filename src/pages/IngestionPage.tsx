import { useEffect, useState } from 'react'
import {
  Copy, CheckCheck, AlertTriangle, ChevronRight,
  CheckCircle2, XCircle, HelpCircle, GitMerge, RefreshCw,
  Lightbulb, Tag, Eye, EyeOff, Send, BookOpen, FileText,
  Wand2, Info, Download
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type {
  SourceBook, SourceChunk, ArticleType, ArticleSection, ArticleAlias, Tag as TagType,
  IngestionJob, DraftFact, DraftFactStatus, LabelType
} from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { VerificationBadge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { buildIngestionPromptV2 } from '@/lib/ingestionPromptV2'
import { exportDraftFactsCsv } from '@/lib/utils/export'
import type { IngestionImportV2 } from '@/lib/validation/ingestionSchemaV2'
import { validateIngestionV2 } from '@/lib/validation/ingestionSchemaV2'
import { generateSlug } from '@/lib/utils/slug'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils/cn'
import { formatRelative } from '@/lib/utils/format'

interface ArticleRef { id: string; title: string; slug: string; article_type_slug: string | null }

type Panel = 'source' | 'target' | 'prompt' | 'import' | 'review' | 'publish'

const PANELS: { key: Panel; label: string; step: number }[] = [
  { key: 'source', label: 'Source Setup', step: 1 },
  { key: 'target', label: 'Target Article', step: 2 },
  { key: 'prompt', label: 'Prompt Generator', step: 3 },
  { key: 'import', label: 'Import AI Output', step: 4 },
  { key: 'review', label: 'Review Table', step: 5 },
  { key: 'publish', label: 'Publish', step: 6 },
]

export function IngestionPage() {
  const { user } = useAuthStore()
  const [panel, setPanel] = useState<Panel>('source')

  // Data
  const [books, setBooks] = useState<SourceBook[]>([])
  const [chunks, setChunks] = useState<SourceChunk[]>([])
  const [articleTypes, setArticleTypes] = useState<ArticleType[]>([])
  const [articles, setArticles] = useState<ArticleRef[]>([])
  const [jobs, setJobs] = useState<IngestionJob[]>([])
  const [activeJob, setActiveJob] = useState<IngestionJob | null>(null)
  const [draftFacts, setDraftFacts] = useState<DraftFact[]>([])

  // Source Setup
  const [selectedBook, setSelectedBook] = useState('')
  const [selectedChunk, setSelectedChunk] = useState('')
  const [chunkText, setChunkText] = useState('')
  const [chapter, setChapter] = useState('')
  const [sectionTitle, setSectionTitle] = useState('')
  const [pageStart, setPageStart] = useState('')
  const [pageEnd, setPageEnd] = useState('')

  // Target Article
  const [articleTitle, setArticleTitle] = useState('')
  const [selectedType, setSelectedType] = useState('')
  const [targetArticleId, setTargetArticleId] = useState('')
  const [existingSections, setExistingSections] = useState<ArticleSection[]>([])
  const [existingAliases, setExistingAliases] = useState<ArticleAlias[]>([])
  const [existingTags, setExistingTags] = useState<TagType[]>([])

  // Prompt options
  const [includeExistingContent, setIncludeExistingContent] = useState(false)
  const [includeDuplicateDetection, setIncludeDuplicateDetection] = useState(false)
  const [includeConflictDetection, setIncludeConflictDetection] = useState(false)
  const [includeImageSuggestions, setIncludeImageSuggestions] = useState(true)
  const [strictJsonOnly, setStrictJsonOnly] = useState(true)
  const [generatedPrompt, setGeneratedPrompt] = useState('')
  const [copied, setCopied] = useState(false)

  // Import
  const [jsonInput, setJsonInput] = useState('')
  const [jsonErrors, setJsonErrors] = useState<string[]>([])
  const [jobTitle, setJobTitle] = useState('')
  const [importedData, setImportedData] = useState<IngestionImportV2 | null>(null)
  const [savingJob, setSavingJob] = useState(false)

  // Review
  const [publishingFact, setPublishingFact] = useState<string | null>(null)

  useEffect(() => { loadAll() }, [user])

  async function loadAll() {
    const [booksRes, typesRes, articlesRes, jobsRes] = await Promise.all([
      supabase.from('source_books').select('*').eq('user_id', user!.id).order('title'),
      supabase.from('article_types').select('*').eq('user_id', user!.id).order('name'),
      supabase.from('articles').select('id, title, slug, article_type_slug').eq('user_id', user!.id).order('title'),
      supabase.from('ingestion_jobs').select('*, source_books(title, abbreviation)').eq('user_id', user!.id).order('created_at', { ascending: false }).limit(30),
    ])
    if (booksRes.data) setBooks(booksRes.data)
    if (typesRes.data) setArticleTypes(typesRes.data)
    if (articlesRes.data) setArticles(articlesRes.data)
    if (jobsRes.data) setJobs(jobsRes.data)
  }

  async function loadChunks(bookId: string) {
    const { data } = await supabase
      .from('source_chunks').select('*')
      .eq('source_book_id', bookId)
      .order('page_start', { nullsFirst: false })
    if (data) setChunks(data)
  }

  async function loadArticleContent(articleId: string) {
    const [sectRes, aliasRes, tagRes] = await Promise.all([
      supabase.from('article_sections')
        .select('*, article_blocks(*)')
        .eq('article_id', articleId)
        .order('order_index'),
      supabase.from('article_aliases').select('*').eq('article_id', articleId),
      supabase.from('article_tags').select('tags(*)').eq('article_id', articleId),
    ])
    if (sectRes.data) setExistingSections(sectRes.data as ArticleSection[])
    if (aliasRes.data) setExistingAliases(aliasRes.data as ArticleAlias[])
    if (tagRes.data) {
      const tags = tagRes.data.flatMap(row => {
        const t = (row as { tags: TagType | TagType[] | null }).tags
        return t ? (Array.isArray(t) ? t : [t]) : []
      })
      setExistingTags(tags)
    }
  }

  function handleBookChange(bookId: string) {
    setSelectedBook(bookId)
    setSelectedChunk('')
    setChunkText('')
    if (bookId) loadChunks(bookId)
  }

  function handleChunkSelect(chunkId: string) {
    setSelectedChunk(chunkId)
    const chunk = chunks.find(c => c.id === chunkId)
    if (chunk) {
      setChunkText(chunk.raw_text)
      setChapter(chunk.chapter || '')
      setSectionTitle(chunk.section_title || '')
      setPageStart(chunk.page_start?.toString() || '')
      setPageEnd(chunk.page_end?.toString() || '')
    }
  }

  function handleTargetArticleChange(articleId: string) {
    setTargetArticleId(articleId)
    if (articleId) {
      const art = articles.find(a => a.id === articleId)
      if (art) {
        setArticleTitle(art.title)
        const type = articleTypes.find(t => t.slug === art.article_type_slug)
        if (type) setSelectedType(type.id)
      }
      loadArticleContent(articleId)
    } else {
      setExistingSections([])
      setExistingAliases([])
      setExistingTags([])
    }
  }

  function generatePrompt() {
    const book = books.find(b => b.id === selectedBook) || null
    const chunk = chunks.find(c => c.id === selectedChunk) || null
    const type = articleTypes.find(t => t.id === selectedType) || null

    if (!chunkText && !chunk) {
      toast.error('Add source text before generating the prompt')
      return
    }

    const prompt = buildIngestionPromptV2({
      sourceBook: book,
      chunk,
      customText: !selectedChunk ? chunkText : (chunkText !== chunk?.raw_text ? chunkText : ''),
      chapter,
      sectionTitle,
      pageStart,
      pageEnd,
      articleTitle,
      articleType: type,
      existingSections: includeExistingContent ? existingSections : [],
      existingAliases,
      existingTags,
      options: {
        includeExistingContent,
        includeDuplicateDetection,
        includeConflictDetection,
        includeImageSuggestions,
        strictJsonOnly,
      },
    })

    setGeneratedPrompt(prompt)
  }

  async function copyPrompt() {
    if (!generatedPrompt) return
    await navigator.clipboard.writeText(generatedPrompt)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('Prompt copied — paste into Claude, GPT-4, or Gemini')
  }

  function validateJson(): IngestionImportV2 | null {
    setJsonErrors([])
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonInput)
    } catch {
      setJsonErrors(['Invalid JSON — could not parse. Make sure the AI output starts with { and ends with }'])
      return null
    }
    const result = validateIngestionV2(parsed)
    if (!result.success) {
      setJsonErrors(result.errors)
      return null
    }
    setImportedData(result.data)
    toast.success(`JSON valid — ${result.data.facts.length} facts, ${result.data.proposed_aliases?.length || 0} aliases, ${result.data.proposed_tags?.length || 0} tags`)
    return result.data
  }

  async function importJson() {
    const data = importedData || validateJson()
    if (!data) return
    setSavingJob(true)
    try {
      const title = jobTitle.trim() || data.article_title
      const book = books.find(b =>
        b.abbreviation?.toLowerCase() === data.source.source_book_title?.toLowerCase() ||
        b.title.toLowerCase() === (data.source.source_book_title || '').toLowerCase()
      )

      // Create or find target article
      let targetId = targetArticleId
      if (!targetId) {
        const slug = generateSlug(data.article_title)
        const type = articleTypes.find(t => t.slug === data.article_type)
        const { data: existing } = await supabase.from('articles').select('id').eq('slug', slug).eq('user_id', user!.id).single()
        if (existing) {
          targetId = existing.id
        } else {
          const { data: created } = await supabase.from('articles').insert({
            user_id: user!.id, title: data.article_title,
            slug, article_type_id: type?.id || null,
            article_type_slug: data.article_type, status: 'draft',
          }).select().single()
          if (created) targetId = created.id
        }
      }

      // Create ingestion job
      const { data: job } = await supabase.from('ingestion_jobs').insert({
        user_id: user!.id, title,
        status: 'review',
        source_book_id: book?.id || null,
        target_article_id: targetId || null,
        article_type_slug: data.article_type,
        raw_output: jsonInput,
      }).select().single()

      if (!job) throw new Error('Failed to create job')

      // Create source chunk
      let sourceChunkId: string | null = selectedChunk || null
      if (!sourceChunkId && (chunkText || chapter || sectionTitle)) {
        const { data: sc } = await supabase.from('source_chunks').insert({
          user_id: user!.id,
          source_book_id: book?.id || null,
          chapter: data.source.chapter || chapter || null,
          section_title: data.source.section_title || sectionTitle || null,
          page_start: data.source.page_start || (pageStart ? parseInt(pageStart) : null),
          page_end: data.source.page_end || (pageEnd ? parseInt(pageEnd) : null),
          raw_text: chunkText || `[Auto from ingestion: ${title}]`,
        }).select().single()
        if (sc) sourceChunkId = sc.id
      }

      // Insert draft facts
      const factInserts = data.facts.map(fact => ({
        user_id: user!.id,
        ingestion_job_id: job.id,
        proposed_article_id: targetId || null,
        proposed_section_title: fact.proposed_section_title,
        proposed_block_content: fact.proposed_bullet,
        evidence_text: fact.evidence_text,
        source_chunk_id: sourceChunkId,
        citation_label: fact.citation_label,
        page_start: fact.page_start || (pageStart ? parseInt(pageStart) : null),
        page_end: fact.page_end || (pageEnd ? parseInt(pageEnd) : null),
        label_type: fact.label_type || null,
        verification_status: (fact.verification_status || 'needs_review') as DraftFactStatus,
        possible_duplicate_of: fact.possible_duplicate_of || null,
        possible_conflict_with: fact.possible_conflict_with || null,
        review_note: [
          fact.reason_for_status,
          fact.notes,
          fact.proposed_parent_section_title ? `Sub-section: ${fact.proposed_parent_section_title}` : null,
        ].filter(Boolean).join(' | ') || null,
      }))
      await supabase.from('draft_facts').insert(factInserts)

      // Apply proposed aliases
      if (targetId && data.proposed_aliases?.length) {
        const aliasInserts = data.proposed_aliases
          .filter(a => a.verification_status === 'supported')
          .map(a => ({
            user_id: user!.id,
            article_id: targetId,
            alias: a.alias,
            alias_type: a.alias_type,
          }))
        if (aliasInserts.length) {
          await supabase.from('article_aliases').upsert(aliasInserts, { onConflict: 'article_id,alias' })
        }
      }

      toast.success(`Imported ${data.facts.length} facts${data.review_flags?.length ? `, ${data.review_flags.length} review flags` : ''}`)
      setJsonInput('')
      setJobTitle('')
      setImportedData(null)
      loadAll()
      setActiveJob(job)
      const { data: facts } = await supabase.from('draft_facts').select('*').eq('ingestion_job_id', job.id).order('created_at')
      if (facts) setDraftFacts(facts)
      setPanel('review')
    } catch (e) {
      toast.error('Import failed')
      console.error(e)
    } finally {
      setSavingJob(false)
    }
  }

  async function openJob(job: IngestionJob) {
    setActiveJob(job)
    const { data } = await supabase.from('draft_facts').select('*').eq('ingestion_job_id', job.id).order('created_at')
    if (data) setDraftFacts(data)
    setPanel('review')
  }

  async function updateFactStatus(factId: string, status: DraftFactStatus, note?: string) {
    await supabase.from('draft_facts').update({ verification_status: status, review_note: note || null }).eq('id', factId)
    setDraftFacts(fs => fs.map(f => f.id === factId ? { ...f, verification_status: status, review_note: note || f.review_note } : f))
  }

  async function publishFact(fact: DraftFact) {
    if (!fact.proposed_article_id) { toast.error('No target article set'); return }
    setPublishingFact(fact.id)
    try {
      const sectionRes = await supabase
        .from('article_sections')
        .select('id, article_blocks(order_index)')
        .eq('article_id', fact.proposed_article_id)
        .ilike('title', fact.proposed_section_title || '')
        .limit(1)
        .single()
      const existingSection = sectionRes.error ? null : sectionRes.data

      let sectionId: string
      if (existingSection) {
        sectionId = existingSection.id
      } else {
        const { data: s, error } = await supabase.from('article_sections').insert({
          user_id: user!.id,
          article_id: fact.proposed_article_id,
          title: fact.proposed_section_title || 'Imported',
          order_index: 999,
        }).select().single()
        if (error || !s) { toast.error('Could not create section'); return }
        sectionId = s.id
      }

      const blockOrder = (existingSection as { article_blocks?: { order_index: number }[] } | null)?.article_blocks?.length || 0

      const { data: block } = await supabase.from('article_blocks').insert({
        user_id: user!.id,
        section_id: sectionId,
        block_type: 'bullet',
        content: fact.proposed_block_content,
        order_index: blockOrder,
        label_type: (fact.label_type as LabelType) || null,
        verification_status: 'supported',
      }).select().single()

      if (block && fact.evidence_text) {
        await supabase.from('block_citations').insert({
          user_id: user!.id,
          block_id: block.id,
          source_chunk_id: fact.source_chunk_id || null,
          citation_label: fact.citation_label || 'Ref',
          evidence_text: fact.evidence_text,
          page_start: fact.page_start || null,
          page_end: fact.page_end || null,
          confidence: 'high',
        })
      }

      await supabase.from('draft_facts').update({ verification_status: 'approved', published_block_id: block?.id }).eq('id', fact.id)
      setDraftFacts(fs => fs.map(f => f.id === fact.id ? { ...f, verification_status: 'approved' } : f))
      // Refresh FTS index so new block content is searchable
      await supabase.rpc('refresh_article_search_vector', { p_article_id: fact.proposed_article_id })
      toast.success('Published to article')
    } finally {
      setPublishingFact(null)
    }
  }

  async function publishAllApproved() {
    const pending = draftFacts.filter(f => f.verification_status === 'needs_review' && f.evidence_text)
    for (const fact of pending) {
      await publishFact(fact)
    }
  }

  const bookOptions = [
    { value: '', label: 'No book (custom text)' },
    ...books.map(b => ({ value: b.id, label: `${b.title}${b.edition ? ` (${b.edition})` : ''}` })),
  ]
  const chunkOptions = [
    { value: '', label: 'Manual text entry' },
    ...chunks.map(c => ({
      value: c.id,
      label: [c.chapter, c.section_title, c.page_start ? `p.${c.page_start}` : null].filter(Boolean).join(' · ') || `Chunk ${c.id.slice(-4)}`
    })),
  ]
  const typeOptions = [
    { value: '', label: 'Select article type' },
    ...articleTypes.map(t => ({ value: t.id, label: t.name })),
  ]
  const articleOptions = [
    { value: '', label: 'Create new article from title above' },
    ...articles.map(a => ({ value: a.id, label: a.title })),
  ]

  const factStats = {
    total: draftFacts.length,
    pending: draftFacts.filter(f => f.verification_status === 'needs_review').length,
    approved: draftFacts.filter(f => f.verification_status === 'approved').length,
    unsupported: draftFacts.filter(f => f.verification_status === 'unsupported').length,
    conflict: draftFacts.filter(f => f.verification_status === 'conflict').length,
    duplicate: draftFacts.filter(f => f.verification_status === 'duplicate_candidate').length,
    rejected: draftFacts.filter(f => f.verification_status === 'rejected').length,
  }
  const noEvidenceFacts = draftFacts.filter(f => !f.evidence_text)
  const canPublish = factStats.unsupported === 0 && noEvidenceFacts.length === 0

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Ingestion Workspace"
        description="No-hallucination source-to-article conversion"
      />

      {/* Step nav */}
      <div className="bg-white border-b border-slate-200 px-6 overflow-x-auto">
        <div className="flex items-stretch min-w-max">
          {PANELS.map((p, i) => (
            <button
              key={p.key}
              onClick={() => setPanel(p.key)}
              className={cn(
                'flex items-center gap-2 px-4 py-3 text-sm border-b-2 whitespace-nowrap transition-colors',
                panel === p.key
                  ? 'border-teal-600 text-teal-700 font-medium'
                  : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
              )}
            >
              <span className={cn(
                'w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0',
                panel === p.key ? 'bg-teal-600 text-white' : 'bg-slate-200 text-slate-500'
              )}>{p.step}</span>
              {p.label}
              {i < PANELS.length - 1 && <ChevronRight className="w-3.5 h-3.5 text-slate-300 ml-1" />}
            </button>
          ))}
        </div>
      </div>

      <div className="p-6">

        {/* ─── Panel 1: Source Setup ─── */}
        {panel === 'source' && (
          <div className="max-w-2xl space-y-5">
            <InfoBox>
              Select a source book and chunk, or paste raw text manually. Fill in chapter, section, and page
              metadata — this becomes the citation for every fact.
            </InfoBox>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-teal-600" /> Source Book
              </h3>
              <Select label="Book" options={bookOptions} value={selectedBook} onChange={e => handleBookChange(e.target.value)} />
              {selectedBook && (
                <Select label="Source Chunk" options={chunkOptions} value={selectedChunk} onChange={e => handleChunkSelect(e.target.value)} />
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <FileText className="w-4 h-4 text-teal-600" /> Source Text
              </h3>
              <Textarea
                label={selectedChunk ? 'Source text (loaded from chunk, editable)' : 'Source text *'}
                value={chunkText}
                onChange={e => setChunkText(e.target.value)}
                rows={10}
                placeholder="Paste raw OCR or copied text from the textbook here…"
                className="font-mono text-xs"
              />
              {chunkText && (
                <p className="text-xs text-slate-400">{chunkText.split(/\s+/).filter(Boolean).length} words</p>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-700">Citation Metadata</h3>
              <div className="grid grid-cols-2 gap-3">
                <Input label="Chapter" value={chapter} onChange={e => setChapter(e.target.value)} placeholder="Chapter 12" />
                <Input label="Section Title" value={sectionTitle} onChange={e => setSectionTitle(e.target.value)} placeholder="Pulmonary Vasculature" />
                <Input label="Page Start" type="number" value={pageStart} onChange={e => setPageStart(e.target.value)} />
                <Input label="Page End" type="number" value={pageEnd} onChange={e => setPageEnd(e.target.value)} />
              </div>
              {(selectedBook || pageStart) && (
                <p className="text-xs text-teal-700 font-medium">
                  Citation label will be: {(() => {
                    const book = books.find(b => b.id === selectedBook)
                    const abbrev = book?.abbreviation || book?.title?.split(' ')[0] || 'Ref'
                    if (pageStart && pageEnd && pageStart !== pageEnd) return `${abbrev} p.${pageStart}–${pageEnd}`
                    if (pageStart) return `${abbrev} p.${pageStart}`
                    return abbrev
                  })()}
                </p>
              )}
            </div>

            <Button onClick={() => setPanel('target')} disabled={!chunkText}>
              Next: Target Article →
            </Button>
          </div>
        )}

        {/* ─── Panel 2: Target Article ─── */}
        {panel === 'target' && (
          <div className="max-w-2xl space-y-5">
            <InfoBox>
              Select an existing article to append facts to, or enter a new article title.
              If you link to an existing article, duplicate and conflict detection will be enabled.
            </InfoBox>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-700">Existing Article (optional)</h3>
              <Select
                label="Link to existing article"
                options={articleOptions}
                value={targetArticleId}
                onChange={e => handleTargetArticleChange(e.target.value)}
              />
              {targetArticleId && existingSections.length > 0 && (
                <div className="text-xs text-slate-500 bg-slate-50 rounded-lg p-3 space-y-1">
                  <p className="font-medium text-slate-700">{existingSections.length} existing sections</p>
                  <p>{existingSections.flatMap(s => s.article_blocks || []).length} existing blocks</p>
                  <p>{existingAliases.length} aliases · {existingTags.length} tags</p>
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-700">
                {targetArticleId ? 'Override Article Info' : 'New Article'}
              </h3>
              <Input
                label="Article Title *"
                value={articleTitle}
                onChange={e => setArticleTitle(e.target.value)}
                placeholder="e.g. Pulmonary Embolism"
              />
              <Select
                label="Article Type *"
                options={typeOptions}
                value={selectedType}
                onChange={e => setSelectedType(e.target.value)}
              />
              {selectedType && (
                <div className="text-xs text-slate-500 bg-slate-50 rounded-lg p-3">
                  <p className="font-medium text-slate-700 mb-1">Template sections:</p>
                  {articleTypes.find(t => t.id === selectedType)?.template_sections
                    .filter(s => !s.parent_key)
                    .sort((a, b) => a.order - b.order)
                    .map(s => <span key={s.key} className="inline-block mr-2 mb-1 px-2 py-0.5 bg-white border border-slate-200 rounded text-slate-600">{s.title}</span>)
                  }
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setPanel('source')}>← Back</Button>
              <Button onClick={() => setPanel('prompt')} disabled={!articleTitle || !selectedType}>
                Next: Generate Prompt →
              </Button>
            </div>
          </div>
        )}

        {/* ─── Panel 3: Prompt Generator ─── */}
        {panel === 'prompt' && (
          <div className="max-w-3xl space-y-5">
            <InfoBox>
              Configure options and generate the ingestion prompt. Copy it, paste into Claude/GPT-4/Gemini,
              and paste the JSON output back in Step 4.
            </InfoBox>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-teal-600" /> Prompt Options
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <ToggleOption
                  label="Include existing content"
                  hint="Sends existing article bullets so AI can detect duplicates"
                  value={includeExistingContent}
                  onChange={v => { setIncludeExistingContent(v); if (v) setIncludeDuplicateDetection(true) }}
                  disabled={!targetArticleId}
                />
                <ToggleOption
                  label="Duplicate detection"
                  hint="AI will flag facts that match existing bullets"
                  value={includeDuplicateDetection}
                  onChange={setIncludeDuplicateDetection}
                  disabled={!targetArticleId}
                />
                <ToggleOption
                  label="Conflict detection"
                  hint="AI will flag facts that conflict with existing bullets"
                  value={includeConflictDetection}
                  onChange={setIncludeConflictDetection}
                  disabled={!targetArticleId}
                />
                <ToggleOption
                  label="Suggest images"
                  hint="AI will suggest figures mentioned in the source text"
                  value={includeImageSuggestions}
                  onChange={setIncludeImageSuggestions}
                />
                <ToggleOption
                  label="Strict JSON-only output"
                  hint="Tells AI to output only JSON, no explanation (recommended)"
                  value={strictJsonOnly}
                  onChange={setStrictJsonOnly}
                />
              </div>
            </div>

            <Button
              onClick={generatePrompt}
              icon={<Wand2 className="w-4 h-4" />}
              className="w-full sm:w-auto"
            >
              Generate Ingestion Prompt
            </Button>

            {generatedPrompt && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Generated Prompt</p>
                    <p className="text-xs text-slate-400">{generatedPrompt.split(/\s+/).length} words · 25 no-hallucination rules</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={copyPrompt}
                    icon={copied ? <CheckCheck className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  >
                    {copied ? 'Copied!' : 'Copy Prompt'}
                  </Button>
                </div>
                <pre className="text-xs bg-slate-900 text-slate-100 p-4 rounded-xl overflow-x-auto whitespace-pre-wrap max-h-96 overflow-y-auto border border-slate-700">
                  {generatedPrompt}
                </pre>
                <div className="bg-teal-50 border border-teal-200 rounded-lg p-3 text-sm text-teal-800">
                  <strong>Next:</strong> Copy the prompt above → paste into Claude, GPT-4, or Gemini →
                  paste the JSON output into Step 4.
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setPanel('target')}>← Back</Button>
              <Button onClick={() => setPanel('import')}>Next: Import AI Output →</Button>
            </div>
          </div>
        )}

        {/* ─── Panel 4: Import AI Output ─── */}
        {panel === 'import' && (
          <div className="max-w-2xl space-y-5">
            <InfoBox variant="warning">
              <strong>No-hallucination rule:</strong> Every fact must have evidence_text and citation_label.
              Facts without evidence will be flagged and cannot be published.
            </InfoBox>

            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
              <Input
                label="Job Title (optional)"
                value={jobTitle}
                onChange={e => setJobTitle(e.target.value)}
                placeholder="e.g. PE from Grainger Ch.12 p.847"
              />

              <Textarea
                label="Paste AI JSON Output *"
                value={jsonInput}
                onChange={e => { setJsonInput(e.target.value); setJsonErrors([]); setImportedData(null) }}
                rows={16}
                placeholder={'Paste the JSON object returned by the AI here…\n{"article_title": "...", "facts": [...]}'}
                className="font-mono text-xs"
              />

              {jsonErrors.length > 0 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm font-medium text-red-700 mb-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 inline mr-1" />
                    Validation Errors ({jsonErrors.length})
                  </p>
                  <ul className="text-xs text-red-600 space-y-0.5 list-disc pl-4">
                    {jsonErrors.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                </div>
              )}

              {importedData && (
                <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-800 space-y-1">
                  <p className="font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" /> JSON valid
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="bg-white rounded p-2 text-center">
                      <p className="text-lg font-bold text-slate-800">{importedData.facts.length}</p>
                      <p className="text-slate-500">facts</p>
                    </div>
                    <div className="bg-white rounded p-2 text-center">
                      <p className="text-lg font-bold text-slate-800">{importedData.proposed_aliases?.length || 0}</p>
                      <p className="text-slate-500">aliases</p>
                    </div>
                    <div className="bg-white rounded p-2 text-center">
                      <p className="text-lg font-bold text-slate-800">{importedData.review_flags?.length || 0}</p>
                      <p className="text-slate-500">flags</p>
                    </div>
                  </div>
                  {importedData.review_flags && importedData.review_flags.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <p className="text-xs font-medium text-amber-700">Review flags from AI:</p>
                      {importedData.review_flags.map((flag, i) => (
                        <div key={i} className="text-xs flex gap-1.5">
                          <span className={cn('px-1.5 py-0.5 rounded font-medium uppercase shrink-0', flagColor(flag.type))}>
                            {flag.type.replace('_', ' ')}
                          </span>
                          <span className="text-slate-600">{flag.description}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <Button variant="secondary" onClick={validateJson} disabled={!jsonInput}>
                Validate JSON
              </Button>
              <Button
                onClick={importJson}
                loading={savingJob}
                disabled={!jsonInput}
                icon={<Send className="w-4 h-4" />}
              >
                Import Draft Facts
              </Button>
            </div>
          </div>
        )}

        {/* ─── Panel 5: Review Table ─── */}
        {panel === 'review' && (
          <div className="max-w-5xl space-y-4">
            {!activeJob ? (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-700">Ingestion Jobs</p>
                  <Button size="sm" variant="secondary" icon={<RefreshCw className="w-3.5 h-3.5" />} onClick={loadAll}>
                    Refresh
                  </Button>
                </div>
                {jobs.length === 0 ? (
                  <EmptyState
                    icon={<GitMerge className="w-6 h-6" />}
                    title="No ingestion jobs"
                    description="Use Steps 1–4 to create your first ingestion job."
                  />
                ) : (
                  <div className="space-y-2">
                    {jobs.map(job => (
                      <div
                        key={job.id}
                        onClick={() => openJob(job)}
                        className="flex items-center gap-3 p-3.5 bg-white rounded-lg border border-slate-200 hover:border-slate-300 cursor-pointer hover:shadow-sm transition-all"
                      >
                        <GitMerge className="w-4 h-4 text-slate-400 shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{job.title}</p>
                          <p className="text-xs text-slate-400">
                            {(job.source_books as { title?: string } | undefined)?.title || '—'} · {formatRelative(job.created_at)}
                          </p>
                        </div>
                        <span className={cn(
                          'text-xs px-2 py-0.5 rounded font-medium shrink-0',
                          job.status === 'completed' ? 'bg-green-100 text-green-700' :
                          job.status === 'review' ? 'bg-amber-100 text-amber-700' :
                          'bg-slate-100 text-slate-600'
                        )}>{job.status}</span>
                        <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <button
                    onClick={() => setActiveJob(null)}
                    className="text-teal-700 text-sm hover:underline"
                  >
                    ← All jobs
                  </button>
                  <h2 className="text-base font-semibold text-slate-900">{activeJob.title}</h2>
                </div>

                {/* Stats bar */}
                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {[
                    { label: 'Total', val: factStats.total, color: 'text-slate-700' },
                    { label: 'Pending', val: factStats.pending, color: 'text-amber-700' },
                    { label: 'Approved', val: factStats.approved, color: 'text-green-700' },
                    { label: 'Unsupported', val: factStats.unsupported, color: 'text-red-600' },
                    { label: 'Conflict', val: factStats.conflict, color: 'text-orange-600' },
                    { label: 'Duplicate', val: factStats.duplicate, color: 'text-violet-600' },
                    { label: 'Rejected', val: factStats.rejected, color: 'text-slate-400' },
                  ].map(s => (
                    <div key={s.label} className="bg-white rounded-lg border border-slate-200 p-2 text-center">
                      <p className={cn('text-lg font-bold', s.color)}>{s.val}</p>
                      <p className="text-[10px] text-slate-400 uppercase font-medium">{s.label}</p>
                    </div>
                  ))}
                </div>

                {factStats.unsupported > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {factStats.unsupported} unsupported fact{factStats.unsupported > 1 ? 's' : ''} — review before publishing.
                  </div>
                )}
                {noEvidenceFacts.length > 0 && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {noEvidenceFacts.length} fact{noEvidenceFacts.length > 1 ? 's' : ''} missing evidence_text — cannot be published.
                  </div>
                )}

                <div className="space-y-2">
                  {draftFacts.map(fact => (
                    <DraftFactRow
                      key={fact.id}
                      fact={fact}
                      onUpdateStatus={updateFactStatus}
                      onPublish={publishFact}
                      publishing={publishingFact === fact.id}
                    />
                  ))}
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => { setActiveJob(null) }}
                  >
                    ← Back to jobs list
                  </Button>
                  {draftFacts.length > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Download className="w-3.5 h-3.5" />}
                      onClick={() => exportDraftFactsCsv(draftFacts, activeJob.title)}
                    >
                      Export CSV
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setPanel('publish')}
                  >
                    Publish →
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ─── Panel 6: Publish ─── */}
        {panel === 'publish' && (
          <div className="max-w-2xl space-y-5">
            {!activeJob ? (
              <InfoBox variant="warning">
                Open a job from the Review panel first to use the Publish panel.
              </InfoBox>
            ) : (
              <>
                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-700">Job: {activeJob.title}</h3>

                  <div className="grid grid-cols-2 gap-3">
                    <StatCard label="Total facts" value={factStats.total} />
                    <StatCard label="Approved / published" value={factStats.approved} color="text-green-700" />
                    <StatCard label="Pending review" value={factStats.pending} color="text-amber-700" />
                    <StatCard label="Unsupported" value={factStats.unsupported} color="text-red-600" />
                  </div>

                  {!canPublish && (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700 space-y-1">
                      <p className="font-medium flex items-center gap-1.5">
                        <XCircle className="w-4 h-4" /> Cannot publish yet
                      </p>
                      {factStats.unsupported > 0 && <p>• {factStats.unsupported} unsupported fact{factStats.unsupported > 1 ? 's' : ''} — reject or flag them first</p>}
                      {noEvidenceFacts.length > 0 && <p>• {noEvidenceFacts.length} fact{noEvidenceFacts.length > 1 ? 's' : ''} missing evidence_text</p>}
                    </div>
                  )}

                  {canPublish && factStats.pending > 0 && (
                    <div className="bg-teal-50 border border-teal-200 rounded-lg p-3 text-sm text-teal-800">
                      <p className="font-medium">{factStats.pending} fact{factStats.pending > 1 ? 's' : ''} ready to publish</p>
                      <p className="text-xs mt-0.5">All have evidence and no unsupported flags.</p>
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <Button
                    onClick={publishAllApproved}
                    disabled={!canPublish || factStats.pending === 0}
                    icon={<Send className="w-4 h-4" />}
                  >
                    Publish {factStats.pending} Facts to Article
                  </Button>
                  <Button variant="secondary" onClick={() => setPanel('review')}>
                    Back to Review
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function InfoBox({ children, variant = 'info' }: { children: React.ReactNode; variant?: 'info' | 'warning' }) {
  return (
    <div className={cn(
      'flex items-start gap-2 p-3 rounded-lg text-sm border',
      variant === 'warning' ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-blue-50 border-blue-200 text-blue-800'
    )}>
      <Info className="w-4 h-4 shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  )
}

function StatCard({ label, value, color = 'text-slate-800' }: { label: string; value: number; color?: string }) {
  return (
    <div className="bg-slate-50 rounded-lg p-3">
      <p className={cn('text-2xl font-bold', color)}>{value}</p>
      <p className="text-xs text-slate-500 mt-0.5">{label}</p>
    </div>
  )
}

function ToggleOption({
  label, hint, value, onChange, disabled
}: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => !disabled && onChange(!value)}
      className={cn(
        'flex items-start gap-3 p-3 rounded-lg border text-left transition-colors',
        disabled ? 'opacity-40 cursor-not-allowed bg-slate-50 border-slate-200' :
        value ? 'bg-teal-50 border-teal-300' : 'bg-slate-50 border-slate-200 hover:border-slate-300'
      )}
    >
      <div className={cn(
        'w-4 h-4 rounded border-2 mt-0.5 flex items-center justify-center shrink-0 transition-colors',
        value ? 'bg-teal-600 border-teal-600' : 'border-slate-300'
      )}>
        {value && <CheckCheck className="w-2.5 h-2.5 text-white" />}
      </div>
      <div>
        <p className="text-xs font-medium text-slate-700">{label}</p>
        <p className="text-[11px] text-slate-400 leading-relaxed">{hint}</p>
      </div>
    </button>
  )
}

function flagColor(type: string) {
  switch (type) {
    case 'ocr_unclear': return 'bg-orange-100 text-orange-700'
    case 'unsupported': return 'bg-red-100 text-red-700'
    case 'possible_conflict': return 'bg-orange-100 text-orange-700'
    case 'possible_duplicate': return 'bg-violet-100 text-violet-700'
    case 'inference_needed': return 'bg-amber-100 text-amber-700'
    case 'missing_context': return 'bg-slate-100 text-slate-600'
    default: return 'bg-slate-100 text-slate-600'
  }
}

// ─── Draft Fact Row ───────────────────────────────────────────────────────────

interface DraftFactRowProps {
  fact: DraftFact
  onUpdateStatus: (id: string, status: DraftFactStatus, note?: string) => void
  onPublish: (fact: DraftFact) => void
  publishing: boolean
}

function DraftFactRow({ fact, onUpdateStatus, onPublish, publishing }: DraftFactRowProps) {
  const [showEvidence, setShowEvidence] = useState(false)
  const [editNote, setEditNote] = useState(false)
  const [note, setNote] = useState(fact.review_note || '')

  const hasEvidence = !!fact.evidence_text
  const isApproved = fact.verification_status === 'approved'
  const isRejected = fact.verification_status === 'rejected'

  return (
    <div className={cn(
      'bg-white rounded-lg border p-3.5 space-y-2.5 transition-colors',
      isApproved && 'border-green-200 bg-green-50/20',
      isRejected && 'border-slate-200 opacity-50',
      fact.verification_status === 'unsupported' && 'border-red-200 bg-red-50/20',
      fact.verification_status === 'conflict' && 'border-orange-200 bg-orange-50/20',
      fact.verification_status === 'duplicate_candidate' && 'border-violet-200 bg-violet-50/20',
      fact.verification_status === 'needs_review' && 'border-amber-100',
    )}>
      {/* Header row */}
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
            <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
              {fact.proposed_section_title}
            </span>
            {fact.label_type && (
              <span className="text-[10px] font-semibold text-violet-600 uppercase bg-violet-50 px-1.5 py-0.5 rounded">
                {fact.label_type.replace('_', ' ')}
              </span>
            )}
            <VerificationBadge status={fact.verification_status} />
            {!hasEvidence && (
              <span className="text-[10px] bg-red-600 text-white px-1.5 py-0.5 rounded font-bold tracking-wide">
                NO EVIDENCE
              </span>
            )}
          </div>
          <p className="text-sm text-slate-800 leading-relaxed">{fact.proposed_block_content}</p>
        </div>
      </div>

      {/* Citation */}
      {fact.citation_label && (
        <p className="text-xs text-slate-500">
          <span className="font-medium text-slate-700">{fact.citation_label}</span>
          {fact.page_start && ` p.${fact.page_start}${fact.page_end && fact.page_end !== fact.page_start ? `–${fact.page_end}` : ''}`}
        </p>
      )}

      {/* Evidence toggle */}
      {hasEvidence && (
        <div>
          <button
            onClick={() => setShowEvidence(v => !v)}
            className="flex items-center gap-1 text-xs text-teal-700 hover:underline"
          >
            {showEvidence ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {showEvidence ? 'Hide evidence' : 'Show source evidence'}
          </button>
          {showEvidence && (
            <blockquote className="mt-1.5 pl-3 border-l-2 border-teal-300 text-xs text-slate-600 italic leading-relaxed">
              {fact.evidence_text}
            </blockquote>
          )}
        </div>
      )}

      {/* Duplicate / conflict info */}
      {(fact.possible_duplicate_of || fact.possible_conflict_with) && (
        <div className="text-xs space-y-0.5">
          {fact.possible_duplicate_of && (
            <p className="text-violet-700">
              <Lightbulb className="w-3 h-3 inline mr-1" />
              Possible duplicate: <span className="italic">{fact.possible_duplicate_of}</span>
            </p>
          )}
          {fact.possible_conflict_with && (
            <p className="text-orange-700">
              <AlertTriangle className="w-3 h-3 inline mr-1" />
              Possible conflict: <span className="italic">{fact.possible_conflict_with}</span>
            </p>
          )}
        </div>
      )}

      {/* Review note */}
      {fact.review_note && !editNote && (
        <p className="text-xs text-slate-400 italic">{fact.review_note}</p>
      )}
      {editNote && (
        <div className="flex gap-2">
          <input
            type="text"
            className="flex-1 text-xs border border-slate-200 rounded px-2 py-1 text-slate-700 bg-slate-50"
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="Add review note…"
            onKeyDown={e => {
              if (e.key === 'Enter') { onUpdateStatus(fact.id, fact.verification_status, note); setEditNote(false) }
              if (e.key === 'Escape') setEditNote(false)
            }}
            autoFocus
          />
          <Button size="xs" onClick={() => { onUpdateStatus(fact.id, fact.verification_status, note); setEditNote(false) }}>Save</Button>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1.5 flex-wrap border-t border-slate-100 pt-2">
        {!isApproved && !isRejected && (
          <>
            <Button
              size="xs"
              onClick={() => onPublish(fact)}
              loading={publishing}
              disabled={!hasEvidence}
              icon={<CheckCircle2 className="w-3 h-3" />}
              title={!hasEvidence ? 'Cannot publish — missing evidence' : 'Publish to article'}
            >
              Publish
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onUpdateStatus(fact.id, 'approved')}
              icon={<CheckCheck className="w-3 h-3" />}
            >
              Approve
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onUpdateStatus(fact.id, 'needs_review')}
              icon={<HelpCircle className="w-3 h-3" />}
            >
              Flag
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onUpdateStatus(fact.id, 'unsupported')}
            >
              Unsupported
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onUpdateStatus(fact.id, 'duplicate_candidate')}
              icon={<Tag className="w-3 h-3" />}
            >
              Duplicate
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onUpdateStatus(fact.id, 'rejected')}
              icon={<XCircle className="w-3 h-3" />}
            >
              Reject
            </Button>
            <button
              onClick={() => setEditNote(v => !v)}
              className="text-xs text-slate-400 hover:text-slate-600 ml-auto"
            >
              Note
            </button>
          </>
        )}
        {isApproved && <span className="text-xs text-green-700 font-medium flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> Published</span>}
        {isRejected && (
          <>
            <span className="text-xs text-slate-400">Rejected</span>
            <Button size="xs" variant="ghost" onClick={() => onUpdateStatus(fact.id, 'needs_review')}>Undo</Button>
          </>
        )}
      </div>
    </div>
  )
}
