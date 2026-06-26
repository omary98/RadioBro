import { useEffect, useState } from 'react'
import {
  Copy, CheckCheck, AlertTriangle, ChevronRight,
  CheckCircle2, XCircle, HelpCircle, GitMerge
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type {
  SourceBook, SourceChunk, ArticleType,
  IngestionJob, DraftFact, DraftFactStatus, LabelType
} from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { VerificationBadge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs'
import { buildIngestionPrompt } from '@/lib/ingestionPrompt'
import { validateIngestionJson } from '@/lib/validation/ingestionSchema'
import { generateSlug } from '@/lib/utils/slug'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils/cn'
import { formatRelative } from '@/lib/utils/format'

interface ArticleRef { id: string; title: string; slug: string; article_type_slug: string | null }

export function IngestionPage() {
  const { user } = useAuthStore()
  const [tab, setTab] = useState('workspace')
  const [books, setBooks] = useState<SourceBook[]>([])
  const [chunks, setChunks] = useState<SourceChunk[]>([])
  const [articleTypes, setArticleTypes] = useState<ArticleType[]>([])
  const [articles, setArticles] = useState<ArticleRef[]>([])
  const [jobs, setJobs] = useState<IngestionJob[]>([])
  const [activeJob, setActiveJob] = useState<IngestionJob | null>(null)
  const [draftFacts, setDraftFacts] = useState<DraftFact[]>([])
  const [selectedBook, setSelectedBook] = useState('')
  const [selectedChunk, setSelectedChunk] = useState('')
  const [chunkText, setChunkText] = useState('')
  const [articleTitle, setArticleTitle] = useState('')
  const [selectedType, setSelectedType] = useState('')
  const [targetArticleId, setTargetArticleId] = useState('')
  const [chapter, setChapter] = useState('')
  const [sectionTitle, setSectionTitle] = useState('')
  const [pageStart, setPageStart] = useState('')
  const [pageEnd, setPageEnd] = useState('')
  const [generatedPrompt, setGeneratedPrompt] = useState('')
  const [copied, setCopied] = useState(false)
  const [jsonInput, setJsonInput] = useState('')
  const [jsonErrors, setJsonErrors] = useState<string[]>([])
  const [jobTitle, setJobTitle] = useState('')
  const [savingJob, setSavingJob] = useState(false)
  const [publishingFact, setPublishingFact] = useState<string | null>(null)

  useEffect(() => { loadAll() }, [user])

  async function loadAll() {
    const [booksRes, typesRes, articlesRes, jobsRes] = await Promise.all([
      supabase.from('source_books').select('*').eq('user_id', user!.id).order('title'),
      supabase.from('article_types').select('*').eq('user_id', user!.id).order('name'),
      supabase.from('articles').select('id, title, slug, article_type_slug').eq('user_id', user!.id).order('title'),
      supabase.from('ingestion_jobs').select('*, source_books(title, abbreviation)').eq('user_id', user!.id).order('created_at', { ascending: false }).limit(20),
    ])
    if (booksRes.data) setBooks(booksRes.data)
    if (typesRes.data) setArticleTypes(typesRes.data)
    if (articlesRes.data) setArticles(articlesRes.data)
    if (jobsRes.data) setJobs(jobsRes.data)
  }

  async function loadChunks(bookId: string) {
    const { data } = await supabase
      .from('source_chunks')
      .select('*')
      .eq('source_book_id', bookId)
      .order('page_start', { nullsFirst: false })
    if (data) setChunks(data)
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

  function generatePrompt() {
    const book = books.find(b => b.id === selectedBook) || null
    const chunk = chunks.find(c => c.id === selectedChunk) || null
    const type = articleTypes.find(t => t.id === selectedType) || null

    const effectiveChunk = chunk ? { ...chunk, raw_text: chunkText || chunk.raw_text } : {
      id: '', user_id: user!.id, source_book_id: selectedBook || null, source_document_id: null,
      chapter: chapter || null, section_title: sectionTitle || null, subsection_title: null,
      page_start: pageStart ? parseInt(pageStart) : null,
      page_end: pageEnd ? parseInt(pageEnd) : null,
      location_label: null, raw_text: chunkText,
      created_at: '', updated_at: '',
    } as SourceChunk

    const prompt = buildIngestionPrompt({
      sourceBook: book,
      chunk: chunkText ? effectiveChunk : null,
      customText: !selectedChunk ? chunkText : undefined,
      articleTitle,
      articleType: type,
    })

    setGeneratedPrompt(prompt)
  }

  async function copyPrompt() {
    await navigator.clipboard.writeText(generatedPrompt)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('Prompt copied to clipboard')
  }

  function validateJson() {
    setJsonErrors([])
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonInput)
    } catch {
      setJsonErrors(['Invalid JSON: could not parse'])
      return null
    }
    const result = validateIngestionJson(parsed)
    if (!result.success) {
      setJsonErrors(result.errors)
      return null
    }
    return result.data
  }

  async function importJson() {
    const data = validateJson()
    if (!data) return
    setSavingJob(true)
    try {
      const title = jobTitle.trim() || data.article_title
      const book = books.find(b =>
        b.abbreviation?.toLowerCase() === data.source.book_abbreviation?.toLowerCase() ||
        b.title.toLowerCase() === data.source.book_title?.toLowerCase()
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

      // Create source chunk from metadata
      let sourceChunkId: string | null = null
      const meta = data.source_chunk_metadata
      if (chunkText || meta.chapter || meta.section_title) {
        const { data: sc } = await supabase.from('source_chunks').insert({
          user_id: user!.id,
          source_book_id: book?.id || null,
          chapter: meta.chapter || chapter || null,
          section_title: meta.section_title || sectionTitle || null,
          subsection_title: meta.subsection_title || null,
          page_start: meta.page_start || (pageStart ? parseInt(pageStart) : null),
          page_end: meta.page_end || (pageEnd ? parseInt(pageEnd) : null),
          location_label: meta.location_label || null,
          raw_text: chunkText || `[Auto from ingestion job: ${title}]`,
        }).select().single()
        if (sc) sourceChunkId = sc.id
      }

      // Insert draft facts
      const factInserts = data.facts.map((fact) => ({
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
        verification_status: fact.verification_status || 'needs_review',
        possible_duplicate_of: fact.possible_duplicate_of || null,
        possible_conflict_with: fact.possible_conflict_with || null,
        review_note: fact.notes || null,
      }))

      await supabase.from('draft_facts').insert(factInserts)

      toast.success(`Imported ${data.facts.length} draft facts`)
      setJsonInput('')
      setJobTitle('')
      loadAll()
      setTab('jobs')
    } catch (e) {
      toast.error('Import failed')
      console.error(e)
    } finally {
      setSavingJob(false)
    }
  }

  async function openJob(job: IngestionJob) {
    setActiveJob(job)
    const { data } = await supabase
      .from('draft_facts')
      .select('*')
      .eq('ingestion_job_id', job.id)
      .order('created_at')
    if (data) setDraftFacts(data)
  }

  async function updateFactStatus(factId: string, status: DraftFactStatus, note?: string) {
    await supabase.from('draft_facts').update({ verification_status: status, review_note: note || null }).eq('id', factId)
    setDraftFacts(fs => fs.map(f => f.id === factId ? { ...f, verification_status: status } : f))
  }

  async function publishFact(fact: DraftFact) {
    if (!fact.proposed_article_id) { toast.error('No target article set for this fact'); return }
    setPublishingFact(fact.id)
    try {
      // Find or create section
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
      toast.success('Fact published to article')
    } finally {
      setPublishingFact(null)
    }
  }

  const bookOptions = [
    { value: '', label: 'Select source book' },
    ...books.map(b => ({ value: b.id, label: `${b.title}${b.edition ? ` (${b.edition})` : ''}` })),
  ]
  const chunkOptions = [
    { value: '', label: 'Manual text entry' },
    ...chunks.map(c => ({
      value: c.id,
      label: `${c.chapter ? c.chapter + ' · ' : ''}${c.section_title || ''}${c.page_start ? ` p.${c.page_start}` : ''}`.trim() || `Chunk ${c.id.slice(-4)}`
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

  const pendingFacts = draftFacts.filter(f => f.verification_status === 'needs_review')
  const unsupportedFacts = draftFacts.filter(f => f.verification_status === 'unsupported')

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Ingestion Workspace"
        description="No-hallucination source-to-article conversion workflow"
      />

      <Tabs value={tab} onValueChange={setTab} className="flex-1">
        <TabsList className="px-6 bg-white border-b border-slate-200">
          <TabsTrigger value="workspace">Step 1: Generate Prompt</TabsTrigger>
          <TabsTrigger value="import">Step 2: Import JSON</TabsTrigger>
          <TabsTrigger value="jobs">Jobs & Review</TabsTrigger>
        </TabsList>

        {/* Step 1 */}
        <TabsContent value="workspace" className="p-6 max-w-3xl space-y-5">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm text-blue-800">
            <strong>Workflow:</strong> Select a source and configure the target article below.
            Generate a prompt, copy it, paste it into your AI model, then come back to Step 2 to paste the JSON output.
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Select label="Source Book" options={bookOptions} value={selectedBook} onChange={e => handleBookChange(e.target.value)} />
            <Select label="Source Chunk" options={chunkOptions} value={selectedChunk} onChange={e => handleChunkSelect(e.target.value)} />
          </div>

          {!selectedChunk && (
            <Textarea
              label="Source Text (paste if not using stored chunk)"
              value={chunkText}
              onChange={e => setChunkText(e.target.value)}
              rows={6}
              placeholder="Paste the raw OCR/copied text from the textbook here…"
            />
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Input label="Chapter" value={chapter} onChange={e => setChapter(e.target.value)} placeholder="Chapter 5" />
            <Input label="Section" value={sectionTitle} onChange={e => setSectionTitle(e.target.value)} />
            <Input label="Page Start" type="number" value={pageStart} onChange={e => setPageStart(e.target.value)} />
            <Input label="Page End" type="number" value={pageEnd} onChange={e => setPageEnd(e.target.value)} />
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-700">Target Article</h3>
            <div className="grid grid-cols-2 gap-3">
              <Input label="Article Title" value={articleTitle} onChange={e => setArticleTitle(e.target.value)} placeholder="e.g. Pulmonary Embolism" />
              <Select label="Article Type" options={typeOptions} value={selectedType} onChange={e => setSelectedType(e.target.value)} />
            </div>
            <Select label="Link to existing article (optional)" options={articleOptions} value={targetArticleId} onChange={e => setTargetArticleId(e.target.value)} />
          </div>

          <Button onClick={generatePrompt} className="w-full sm:w-auto">
            Generate Ingestion Prompt
          </Button>

          {generatedPrompt && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">Generated Prompt</p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={copyPrompt}
                  icon={copied ? <CheckCheck className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                >
                  {copied ? 'Copied!' : 'Copy'}
                </Button>
              </div>
              <pre className="text-xs bg-slate-900 text-slate-100 p-4 rounded-lg overflow-x-auto whitespace-pre-wrap max-h-72 overflow-y-auto">
                {generatedPrompt}
              </pre>
              <p className="text-xs text-slate-500">
                Copy this prompt and paste it into Claude, GPT-4, or any AI model. Then paste the JSON output in Step 2.
              </p>
            </div>
          )}
        </TabsContent>

        {/* Step 2 */}
        <TabsContent value="import" className="p-6 max-w-3xl space-y-5">
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
            <strong>No-hallucination rule:</strong> Every fact must have evidence_text and citation_label.
            Any fact without evidence will be flagged automatically.
          </div>

          <Input
            label="Job Title (optional)"
            value={jobTitle}
            onChange={e => setJobTitle(e.target.value)}
            placeholder="e.g. PE from Grainger Ch.12"
          />

          <Textarea
            label="Paste AI JSON Output *"
            value={jsonInput}
            onChange={e => { setJsonInput(e.target.value); setJsonErrors([]) }}
            rows={14}
            placeholder='Paste the JSON object returned by the AI model here…&#10;{"article_title": "...", "facts": [...]}'
            className="font-mono text-xs"
          />

          {jsonErrors.length > 0 && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm font-medium text-red-700 mb-1">Validation Errors:</p>
              <ul className="text-xs text-red-600 space-y-0.5 list-disc pl-4">
                {jsonErrors.map((e, i) => <li key={i}>{e}</li>)}
              </ul>
            </div>
          )}

          <div className="flex gap-2">
            <Button variant="secondary" onClick={validateJson}>Validate JSON</Button>
            <Button onClick={importJson} loading={savingJob}>Import Draft Facts</Button>
          </div>
        </TabsContent>

        {/* Jobs */}
        <TabsContent value="jobs" className="p-6 max-w-5xl">
          {!activeJob ? (
            <div className="space-y-3">
              {jobs.length === 0 ? (
                <EmptyState
                  icon={<GitMerge className="w-6 h-6" />}
                  title="No ingestion jobs"
                  description="Use Steps 1 & 2 to create your first ingestion job."
                />
              ) : (
                jobs.map(job => (
                  <div
                    key={job.id}
                    onClick={() => openJob(job)}
                    className="flex items-center gap-3 p-3.5 bg-white rounded-lg border border-slate-200 hover:border-slate-300 cursor-pointer hover:shadow-sm transition-all"
                  >
                    <GitMerge className="w-4 h-4 text-slate-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800">{job.title}</p>
                      <p className="text-xs text-slate-400">
                        {(job.source_books as { title?: string } | undefined)?.title || 'No book'} · {formatRelative(job.created_at)}
                      </p>
                    </div>
                    <span className={cn(
                      'text-xs px-2 py-0.5 rounded font-medium',
                      job.status === 'completed' ? 'bg-green-100 text-green-700' :
                      job.status === 'review' ? 'bg-amber-100 text-amber-700' :
                      'bg-slate-100 text-slate-600'
                    )}>
                      {job.status}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-300" />
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <button onClick={() => setActiveJob(null)} className="text-teal-700 text-sm hover:underline">← Back to jobs</button>
                <h2 className="text-base font-semibold text-slate-900">{activeJob.title}</h2>
              </div>

              {unsupportedFacts.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">
                  <AlertTriangle className="w-4 h-4 inline mr-1.5" />
                  {unsupportedFacts.length} fact{unsupportedFacts.length > 1 ? 's' : ''} marked unsupported — review before publishing.
                </div>
              )}

              <div className="text-xs text-slate-500 flex gap-4">
                <span>{draftFacts.length} total facts</span>
                <span>{pendingFacts.length} pending review</span>
                <span className="text-green-700">{draftFacts.filter(f => f.verification_status === 'approved').length} approved</span>
                <span className="text-red-600">{unsupportedFacts.length} unsupported</span>
              </div>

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
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

interface DraftFactRowProps {
  fact: DraftFact
  onUpdateStatus: (id: string, status: DraftFactStatus, note?: string) => void
  onPublish: (fact: DraftFact) => void
  publishing: boolean
}

function DraftFactRow({ fact, onUpdateStatus, onPublish, publishing }: DraftFactRowProps) {
  const [showEvidence, setShowEvidence] = useState(false)

  const hasEvidence = !!fact.evidence_text
  const isApproved = fact.verification_status === 'approved'
  const isRejected = fact.verification_status === 'rejected'

  return (
    <div className={cn(
      'bg-white rounded-lg border p-3 space-y-2',
      fact.verification_status === 'approved' && 'border-green-200 bg-green-50/30',
      fact.verification_status === 'rejected' && 'border-slate-200 opacity-60',
      fact.verification_status === 'unsupported' && 'border-red-200 bg-red-50/30',
      fact.verification_status === 'conflict' && 'border-orange-200 bg-orange-50/30',
      fact.verification_status === 'needs_review' && 'border-amber-100',
    )}>
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
            <span className="text-[10px] font-medium text-slate-400 uppercase">{fact.proposed_section_title}</span>
            {fact.label_type && <span className="text-[10px] font-medium text-violet-600 uppercase">{fact.label_type}</span>}
            <VerificationBadge status={fact.verification_status} />
            {!hasEvidence && (
              <span className="text-[10px] bg-red-600 text-white px-1.5 py-0.5 rounded font-bold">NO EVIDENCE</span>
            )}
          </div>
          <p className="text-sm text-slate-800">{fact.proposed_block_content}</p>
        </div>
      </div>

      {fact.citation_label && (
        <p className="text-xs text-slate-500">
          Citation: <span className="font-medium text-slate-700">{fact.citation_label}</span>
          {fact.page_start && ` p.${fact.page_start}${fact.page_end && fact.page_end !== fact.page_start ? `–${fact.page_end}` : ''}`}
        </p>
      )}

      {hasEvidence && (
        <div>
          <button
            onClick={() => setShowEvidence(v => !v)}
            className="text-xs text-teal-700 hover:underline"
          >
            {showEvidence ? 'Hide' : 'Show'} source evidence
          </button>
          {showEvidence && (
            <blockquote className="mt-1 pl-2 border-l-2 border-slate-300 text-xs text-slate-600 italic leading-relaxed">
              {fact.evidence_text}
            </blockquote>
          )}
        </div>
      )}

      {(fact.possible_duplicate_of || fact.possible_conflict_with) && (
        <div className="text-xs text-orange-600">
          {fact.possible_duplicate_of && <p>Possible duplicate of: {fact.possible_duplicate_of}</p>}
          {fact.possible_conflict_with && <p>Possible conflict with: {fact.possible_conflict_with}</p>}
        </div>
      )}

      {fact.review_note && (
        <p className="text-xs text-slate-500 italic">{fact.review_note}</p>
      )}

      <div className="flex items-center gap-2 flex-wrap border-t border-slate-100 pt-2">
        {!isApproved && !isRejected && (
          <>
            <Button
              size="xs"
              variant="secondary"
              onClick={() => onPublish(fact)}
              loading={publishing}
              disabled={!hasEvidence}
              icon={<CheckCircle2 className="w-3 h-3" />}
              title={!hasEvidence ? 'Cannot publish — no evidence' : ''}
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
              onClick={() => onUpdateStatus(fact.id, 'unsupported')}
              icon={<HelpCircle className="w-3 h-3" />}
            >
              Unsupported
            </Button>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => onUpdateStatus(fact.id, 'rejected')}
              icon={<XCircle className="w-3 h-3" />}
            >
              Reject
            </Button>
          </>
        )}
        {isApproved && <span className="text-xs text-green-700 font-medium">✓ Published</span>}
        {isRejected && <span className="text-xs text-slate-400">Rejected</span>}
      </div>
    </div>
  )
}
