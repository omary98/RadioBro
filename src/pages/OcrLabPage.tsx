import { useEffect, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ChevronRight, Copy, Download, CheckCircle2, XCircle,
  AlertTriangle, FileText, Zap, BookOpen, Send, RefreshCw, Eye,
  ClipboardPaste, ExternalLink, Info
} from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { SourceBook, SourceDocument, ArticleType, Article, DraftFact, OcrLabRun, OcrLabArticleProposal } from '@/types/database'
import type { DraftFactStatus } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { PageHeader } from '@/components/layout/PageHeader'
import { buildOcrLabPrompt, buildCitationLabel, cleanOcrText } from '@/lib/ocrLabPrompt'
import { parseOcrLabJson } from '@/lib/validation/ocrLabSchema'
import type { OcrLabOutput } from '@/lib/validation/ocrLabSchema'
import { generateUniqueSlug } from '@/lib/utils/slug'
import { downloadFile } from '@/lib/utils/export'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils/cn'

type OcrStep = 1 | 2 | 3 | 4 | 5 | 6
type TargetMode = 'existing' | 'new' | 'ai_suggest'

const STEPS: { id: OcrStep; label: string; short: string }[] = [
  { id: 1, label: 'Source Setup', short: 'Source' },
  { id: 2, label: 'OCR Text', short: 'OCR' },
  { id: 3, label: 'Target Article', short: 'Target' },
  { id: 4, label: 'Process', short: 'Process' },
  { id: 5, label: 'Review', short: 'Review' },
  { id: 6, label: 'Publish', short: 'Publish' },
]

const STATUS_COLORS: Record<string, string> = {
  supported: 'bg-teal-50 text-teal-700 border-teal-200',
  needs_review: 'bg-amber-50 text-amber-700 border-amber-200',
  unsupported: 'bg-red-50 text-red-700 border-red-200',
  conflict: 'bg-orange-50 text-orange-700 border-orange-200',
  duplicate_candidate: 'bg-purple-50 text-purple-700 border-purple-200',
  rejected: 'bg-slate-50 text-slate-500 border-slate-200',
  approved: 'bg-teal-50 text-teal-700 border-teal-200',
}

const AI_API_ENABLED = import.meta.env.VITE_ENABLE_AI_API === 'true'

// ─────────────────────────────────────────────────────────────────────────────

export function OcrLabPage() {
  const { user } = useAuthStore()
  const navigate = useNavigate()

  // ── navigation ──────────────────────────────────────────────────────────────
  const [step, setStep] = useState<OcrStep>(1)

  // ── source data ─────────────────────────────────────────────────────────────
  const [books, setBooks] = useState<SourceBook[]>([])
  const [documents, setDocuments] = useState<SourceDocument[]>([])
  const [articleTypes, setArticleTypes] = useState<ArticleType[]>([])
  const [articles, setArticles] = useState<Article[]>([])

  // ── panel 1: source setup ──────────────────────────────────────────────────
  const [selectedBookId, setSelectedBookId] = useState('')
  const [selectedDocId, setSelectedDocId] = useState('')
  const [chapter, setChapter] = useState('')
  const [sectionTitle, setSectionTitle] = useState('')
  const [subsectionTitle, setSubsectionTitle] = useState('')
  const [pageStart, setPageStart] = useState('')
  const [pageEnd, setPageEnd] = useState('')

  // ── panel 2: OCR text ────────────────────────────────────────────────────
  const [rawOcrText, setRawOcrText] = useState('')
  const [cleanedText, setCleanedText] = useState('')
  const [showClean, setShowClean] = useState(false)
  const [savedChunkId, setSavedChunkId] = useState<string | null>(null)
  const [savingChunk, setSavingChunk] = useState(false)

  // ── panel 3: target ─────────────────────────────────────────────────────
  const [targetMode, setTargetMode] = useState<TargetMode>('ai_suggest')
  const [targetArticleId, setTargetArticleId] = useState('')
  const [newArticleTitle, setNewArticleTitle] = useState('')
  const [newArticleTypeSlug, setNewArticleTypeSlug] = useState('')
  const [system, setSystem] = useState('')
  const [region, setRegion] = useState('')
  const [pediatricRelevance, setPediatricRelevance] = useState(false)
  const [adultRelevance, setAdultRelevance] = useState(true)
  const [emergencyRelevance, setEmergencyRelevance] = useState(false)

  // ── panel 4: processing ─────────────────────────────────────────────────
  const [processingTab, setProcessingTab] = useState<'copy_paste' | 'auto'>('copy_paste')
  const [promptOptions, setPromptOptions] = useState({
    images: true, duplicates: true, conflicts: true,
  })
  const [generatedPrompt, setGeneratedPrompt] = useState('')
  const [jsonInput, setJsonInput] = useState('')
  const [validationErrors, setValidationErrors] = useState<string[]>([])
  const [validationOk, setValidationOk] = useState(false)
  const [importing, setImporting] = useState(false)
  const [autoRunning, setAutoRunning] = useState(false)

  // ── panel 5 & 6: review / publish ───────────────────────────────────────
  const [currentRun, setCurrentRun] = useState<OcrLabRun | null>(null)
  const [proposals, setProposals] = useState<OcrLabArticleProposal[]>([])
  const [draftFacts, setDraftFacts] = useState<DraftFact[]>([])
  const [expandedEvidence, setExpandedEvidence] = useState<Set<string>>(new Set())
  const [publishing, setPublishing] = useState(false)
  const [publishedCount, setPublishedCount] = useState(0)

  // ── computed ─────────────────────────────────────────────────────────────
  const selectedBook = books.find(b => b.id === selectedBookId) ?? null
  const activeText = cleanedText || rawOcrText
  const wordCount = activeText.trim() ? activeText.trim().split(/\s+/).length : 0
  const charCount = activeText.length
  const tooLong = charCount > 18000
  const citationLabel = buildCitationLabel(selectedBook, chapter, pageStart, pageEnd)

  // ── load on mount ─────────────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      supabase.from('source_books').select('*').eq('user_id', user!.id).order('title'),
      supabase.from('article_types').select('*').eq('user_id', user!.id).order('name'),
      supabase.from('articles').select('id, title, slug, article_type_slug, status').eq('user_id', user!.id).order('title'),
    ]).then(([booksRes, typesRes, articlesRes]) => {
      if (booksRes.data) setBooks(booksRes.data)
      if (typesRes.data) setArticleTypes(typesRes.data)
      if (articlesRes.data) setArticles(articlesRes.data as Article[])
    })
  }, [user])

  useEffect(() => {
    if (!selectedBookId) { setDocuments([]); return }
    supabase.from('source_documents').select('*').eq('source_book_id', selectedBookId).eq('user_id', user!.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => { if (data) setDocuments(data as SourceDocument[]) })
  }, [selectedBookId, user])

  // ── step helpers ─────────────────────────────────────────────────────────

  function canProceed(s: OcrStep): boolean {
    if (s === 1) return !!activeText.trim()
    if (s === 2) return !!activeText.trim()
    if (s === 3) return targetMode === 'existing' ? !!targetArticleId : targetMode === 'new' ? !!newArticleTitle.trim() : true
    if (s === 4) return currentRun !== null
    if (s === 5) return currentRun !== null
    return false
  }

  function goToStep(s: OcrStep) {
    if (s > step && !canProceed(step)) return
    setStep(s)
  }

  // ── panel 2: OCR cleaning ────────────────────────────────────────────────

  function handleCleanPreview() {
    const cleaned = cleanOcrText(rawOcrText)
    setCleanedText(cleaned)
    setShowClean(true)
  }

  async function saveAsChunk() {
    const text = activeText.trim()
    if (!text) { toast.error('No text to save'); return }
    setSavingChunk(true)
    try {
      const { data, error } = await supabase.from('source_chunks').insert({
        user_id: user!.id,
        source_book_id: selectedBookId || null,
        source_document_id: selectedDocId || null,
        chapter: chapter || null,
        section_title: sectionTitle || null,
        subsection_title: subsectionTitle || null,
        page_start: pageStart ? parseInt(pageStart) : null,
        page_end: pageEnd ? parseInt(pageEnd) : null,
        raw_text: text,
      }).select('id').single()
      if (error) throw error
      setSavedChunkId(data.id)
      toast.success('Saved as source chunk')
    } catch {
      toast.error('Failed to save chunk')
    } finally {
      setSavingChunk(false)
    }
  }

  // ── panel 4: prompt generation ───────────────────────────────────────────

  const handleGeneratePrompt = useCallback(() => {
    if (!activeText.trim()) { toast.error('Enter OCR text first (Panel 2)'); return }
    const prompt = buildOcrLabPrompt({
      sourceBook: selectedBook,
      sourceDocumentName: documents.find(d => d.id === selectedDocId)?.file_name,
      chapter: chapter || undefined,
      sectionTitle: sectionTitle || undefined,
      subsectionTitle: subsectionTitle || undefined,
      pageStart: pageStart ? parseInt(pageStart) : null,
      pageEnd: pageEnd ? parseInt(pageEnd) : null,
      citationLabel: citationLabel || 'Source',
      cleanedOcrText: activeText,
      targetMode,
      targetArticleTitle: targetMode === 'existing'
        ? articles.find(a => a.id === targetArticleId)?.title
        : newArticleTitle || undefined,
      targetArticleType: newArticleTypeSlug || undefined,
      includeImageSuggestions: promptOptions.images,
      detectDuplicates: promptOptions.duplicates,
      detectConflicts: promptOptions.conflicts,
    })
    setGeneratedPrompt(prompt)
    toast.success('Prompt generated')
  }, [activeText, selectedBook, documents, selectedDocId, chapter, sectionTitle, subsectionTitle, pageStart, pageEnd, citationLabel, targetMode, targetArticleId, newArticleTitle, newArticleTypeSlug, promptOptions, articles])

  async function validateJson() {
    setValidationErrors([])
    setValidationOk(false)
    if (!jsonInput.trim()) { setValidationErrors(['Paste the JSON output from the AI first.']); return }
    const result = parseOcrLabJson(jsonInput)
    if (result.success) {
      setValidationOk(true)
      toast.success(`Valid — ${result.data.proposed_articles.length} article proposal(s), ${result.data.proposed_articles.reduce((s, a) => s + a.facts.length, 0)} facts`)
    } else {
      setValidationErrors(result.errors)
      toast.error(`${result.errors.length} validation error(s)`)
    }
  }

  // ── import flow ───────────────────────────────────────────────────────────

  async function handleImport() {
    const parsed = parseOcrLabJson(jsonInput)
    if (!parsed.success) { toast.error('Validate the JSON first'); return }
    setImporting(true)
    try {
      await importOcrOutput(parsed.data, 'copy_paste')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setImporting(false)
    }
  }

  async function handleAutoRun() {
    if (!AI_API_ENABLED) return
    if (!generatedPrompt) { toast.error('Generate the prompt first'); return }
    setAutoRunning(true)
    try {
      const { data, error } = await supabase.functions.invoke('ocr-lab-ai', {
        body: { prompt: generatedPrompt },
      })
      if (error) throw error
      const result = parseOcrLabJson(typeof data === 'string' ? data : JSON.stringify(data))
      if (!result.success) { setValidationErrors(result.errors); toast.error('AI returned invalid JSON'); return }
      setJsonInput(typeof data === 'string' ? data : JSON.stringify(data, null, 2))
      setValidationOk(true)
      await importOcrOutput(result.data, 'automatic')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Auto AI failed')
    } finally {
      setAutoRunning(false)
    }
  }

  async function importOcrOutput(output: OcrLabOutput, mode: 'copy_paste' | 'automatic') {
    // 1. Save/update the OCR lab run
    const runPayload = {
      user_id: user!.id,
      source_book_id: selectedBookId || null,
      source_document_id: selectedDocId || null,
      source_chunk_id: savedChunkId,
      run_title: output.run_title,
      chapter: chapter || null,
      section_title: sectionTitle || null,
      subsection_title: subsectionTitle || null,
      page_start: pageStart ? parseInt(pageStart) : null,
      page_end: pageEnd ? parseInt(pageEnd) : null,
      citation_label: citationLabel || null,
      raw_ocr_text: rawOcrText || null,
      cleaned_ocr_text: cleanedText || null,
      generated_prompt: generatedPrompt || null,
      ai_output_json: output as unknown as Record<string, unknown>,
      mode,
      status: 'imported' as const,
    }

    const { data: run, error: runErr } = await supabase
      .from('ocr_lab_runs').insert(runPayload).select().single()
    if (runErr) throw runErr

    const allDraftFacts: DraftFact[] = []
    const newProposals: OcrLabArticleProposal[] = []

    // 2. For each proposed article
    for (const articleData of output.proposed_articles) {
      let articleId: string

      if (targetMode === 'existing' && targetArticleId) {
        articleId = targetArticleId
      } else {
        // Create a new draft article
        const title = articleData.article_title
        const { data: existingSlugs } = await supabase
          .from('articles').select('slug').eq('user_id', user!.id)
        const slugs = (existingSlugs || []).map(r => r.slug)
        const slug = generateUniqueSlug(title, slugs)

        const typeEntry = articleTypes.find(t =>
          t.name.toLowerCase() === articleData.article_type.toLowerCase() ||
          t.slug.toLowerCase() === articleData.article_type.toLowerCase().replace(/\s+/g, '-')
        )

        const { data: newArticle, error: articleErr } = await supabase.from('articles').insert({
          user_id: user!.id,
          title,
          slug,
          article_type_slug: typeEntry?.slug || null,
          status: 'draft',
          summary: articleData.summary || null,
          system: articleData.system || null,
          region: articleData.region || null,
          pediatric_relevance: articleData.pediatric_relevance ?? false,
          adult_relevance: articleData.adult_relevance ?? true,
          emergency_relevance: articleData.emergency_relevance ?? false,
        }).select().single()
        if (articleErr) throw articleErr
        articleId = newArticle.id
      }

      // 3. Create ingestion job for this proposal
      const { data: job, error: jobErr } = await supabase.from('ingestion_jobs').insert({
        user_id: user!.id,
        title: `[OCR Lab] ${articleData.article_title}`,
        status: 'review',
        source_book_id: selectedBookId || null,
        source_chunk_ids: savedChunkId ? [savedChunkId] : null,
        target_article_id: articleId,
        article_type_slug: newArticleTypeSlug || null,
        raw_prompt: generatedPrompt || null,
        raw_output: jsonInput || JSON.stringify(output),
        ocr_lab_run_id: run.id,
      }).select().single()
      if (jobErr) throw jobErr

      // 4. Create proposal row
      const { data: proposal, error: propErr } = await supabase.from('ocr_lab_article_proposals').insert({
        run_id: run.id,
        user_id: user!.id,
        article_temp_id: articleData.article_temp_id,
        target_article_id: articleId,
        ingestion_job_id: job.id,
        proposed_title: articleData.article_title,
        proposed_article_type: articleData.article_type,
        proposed_summary: articleData.summary || null,
        proposed_system: articleData.system || null,
        proposed_region: articleData.region || null,
        pediatric_relevance: articleData.pediatric_relevance ?? false,
        adult_relevance: articleData.adult_relevance ?? true,
        emergency_relevance: articleData.emergency_relevance ?? false,
        verification_status: articleData.verification_status ?? 'needs_review',
        evidence_text: articleData.evidence_text || null,
        status: targetMode === 'existing' ? 'linked' : 'created',
      }).select().single()
      if (propErr) throw propErr
      newProposals.push(proposal as OcrLabArticleProposal)

      // 5. Create draft facts
      if (articleData.facts.length > 0) {
        const factsPayload = articleData.facts.map(fact => ({
          user_id: user!.id,
          ingestion_job_id: job.id,
          proposed_article_id: articleId,
          proposed_section_title: fact.proposed_section_title,
          proposed_block_content: fact.proposed_bullet,
          block_type: fact.block_type || 'bullet',
          evidence_text: fact.evidence_text,
          source_chunk_id: savedChunkId || null,
          citation_label: fact.citation_label || citationLabel || null,
          page_start: fact.page_start ?? null,
          page_end: fact.page_end ?? null,
          label_type: fact.label_type || null,
          verification_status: fact.verification_status as DraftFactStatus,
          review_note: [fact.reason_for_status, fact.notes].filter(Boolean).join(' | ') || null,
          possible_duplicate_of: fact.possible_duplicate_of || null,
          possible_conflict_with: fact.possible_conflict_with || null,
        }))

        const { data: facts, error: factsErr } = await supabase
          .from('draft_facts').insert(factsPayload).select()
        if (factsErr) throw factsErr
        allDraftFacts.push(...(facts as DraftFact[]))
      }

      // 6. Create proposed tags (upsert + link)
      for (const tagData of articleData.proposed_tags ?? []) {
        if (tagData.verification_status === 'needs_review') continue
        const name = tagData.tag.trim().toLowerCase()
        if (!name) continue
        const { data: tag } = await supabase.from('tags')
          .upsert({ user_id: user!.id, name, category: tagData.category || null }, { onConflict: 'user_id,name' })
          .select('id').single()
        if (tag) {
          await supabase.from('article_tags')
            .upsert({ article_id: articleId, tag_id: tag.id }, { onConflict: 'article_id,tag_id' })
        }
      }

      // 7. Create proposed aliases
      for (const aliasData of articleData.proposed_aliases ?? []) {
        if (aliasData.verification_status === 'needs_review') continue
        const alias = aliasData.alias.trim()
        if (!alias) continue
        await supabase.from('article_aliases').upsert(
          { user_id: user!.id, article_id: articleId, alias, alias_type: aliasData.alias_type },
          { onConflict: 'user_id,article_id,alias' }
        ).select()
      }
    }

    setCurrentRun(run as OcrLabRun)
    setProposals(newProposals)
    setDraftFacts(allDraftFacts)
    setPublishedCount(0)
    toast.success(`Imported ${output.proposed_articles.length} proposal(s) and ${allDraftFacts.length} draft facts`)
    setStep(5)
  }

  // ── review actions ────────────────────────────────────────────────────────

  async function updateFactStatus(factId: string, status: DraftFactStatus, note?: string) {
    const { error } = await supabase.from('draft_facts').update({
      verification_status: status,
      ...(note !== undefined ? { review_note: note } : {}),
    }).eq('id', factId)
    if (error) { toast.error('Update failed'); return }
    setDraftFacts(fs => fs.map(f => f.id === factId ? { ...f, verification_status: status } : f))
  }

  function toggleEvidence(id: string) {
    setExpandedEvidence(prev => {
      const n = new Set(prev)
      if (n.has(id)) { n.delete(id) } else { n.add(id) }
      return n
    })
  }

  // ── publish ───────────────────────────────────────────────────────────────

  async function publishFact(fact: DraftFact) {
    if (!fact.proposed_article_id) return
    if (!fact.evidence_text) { toast.error('Cannot publish — no evidence text'); return }
    if (fact.verification_status === 'unsupported') return

    // Find or create section
    let sectionId: string
    const { data: existingSection } = await supabase.from('article_sections')
      .select('id').eq('article_id', fact.proposed_article_id)
      .ilike('title', fact.proposed_section_title || '').maybeSingle()

    if (existingSection) {
      sectionId = existingSection.id
    } else {
      const { data: newSection, error: sectionErr } = await supabase.from('article_sections').insert({
        user_id: user!.id,
        article_id: fact.proposed_article_id,
        title: fact.proposed_section_title || 'General',
        order_index: 99,
      }).select('id').single()
      if (sectionErr) { toast.error('Could not create section'); return }
      sectionId = newSection.id
    }

    // Get next order index
    const { count } = await supabase.from('article_blocks')
      .select('*', { count: 'exact', head: true }).eq('section_id', sectionId)

    // Create block
    const { data: block, error: blockErr } = await supabase.from('article_blocks').insert({
      user_id: user!.id,
      section_id: sectionId,
      block_type: fact.block_type || 'bullet',
      content: fact.proposed_block_content,
      label_type: fact.label_type || null,
      order_index: count ?? 0,
      verification_status: 'supported',
    }).select('id').single()
    if (blockErr) { toast.error('Failed to create block'); return }

    // Create citation
    await supabase.from('block_citations').insert({
      user_id: user!.id,
      block_id: block.id,
      source_book_id: selectedBookId || null,
      source_chunk_id: fact.source_chunk_id || null,
      page_start: fact.page_start,
      page_end: fact.page_end,
      citation_label: fact.citation_label || citationLabel,
      evidence_text: fact.evidence_text,
      confidence: 'high',
    })

    // Mark draft fact as approved
    await supabase.from('draft_facts').update({ verification_status: 'approved', published_block_id: block.id }).eq('id', fact.id)
    setDraftFacts(fs => fs.map(f => f.id === fact.id ? { ...f, verification_status: 'approved', published_block_id: block.id } : f))

    // Refresh FTS
    await supabase.rpc('refresh_article_search_vector', { p_article_id: fact.proposed_article_id })
    setPublishedCount(c => c + 1)
  }

  async function publishAllApproved() {
    const eligible = draftFacts.filter(f =>
      f.verification_status === 'needs_review' || f.verification_status === 'supported'
    )
    if (!eligible.length) { toast('No facts eligible to publish'); return }
    setPublishing(true)
    let count = 0
    for (const fact of eligible) {
      try { await publishFact(fact); count++ } catch { /* individual errors toasted */ }
    }
    if (currentRun) {
      await supabase.from('ocr_lab_runs').update({ status: 'published' }).eq('id', currentRun.id)
    }
    setPublishing(false)
    toast.success(`Published ${count} fact(s)`)
  }

  // ── render helpers ────────────────────────────────────────────────────────

  const statsForProposal = (proposalId: string) => {
    const articleId = proposals.find(p => p.id === proposalId)?.target_article_id
    const facts = draftFacts.filter(f => f.proposed_article_id === articleId)
    return {
      total: facts.length,
      supported: facts.filter(f => f.verification_status === 'supported').length,
      needs_review: facts.filter(f => f.verification_status === 'needs_review').length,
      unsupported: facts.filter(f => f.verification_status === 'unsupported').length,
      approved: facts.filter(f => f.verification_status === 'approved').length,
      rejected: facts.filter(f => f.verification_status === 'rejected').length,
    }
  }

  const globalStats = {
    total: draftFacts.length,
    approved: draftFacts.filter(f => f.verification_status === 'approved').length,
    supported: draftFacts.filter(f => f.verification_status === 'supported').length,
    needs_review: draftFacts.filter(f => f.verification_status === 'needs_review').length,
    unsupported: draftFacts.filter(f => f.verification_status === 'unsupported').length,
    rejected: draftFacts.filter(f => f.verification_status === 'rejected').length,
  }

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="OCR Lab"
        description="Paste textbook OCR text — the app converts it into structured article data"
        actions={
          <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
            <Info className="w-3.5 h-3.5 shrink-0" />
            This does not replace expert review. All facts must be verified.
          </div>
        }
      />

      {/* ── Step nav ── */}
      <div className="bg-white border-b border-slate-200 px-6 py-0 overflow-x-auto">
        <div className="flex min-w-max">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              onClick={() => goToStep(s.id)}
              className={cn(
                'flex items-center gap-2 px-4 py-3.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors',
                step === s.id
                  ? 'border-teal-600 text-teal-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              )}
            >
              <span className={cn(
                'w-5 h-5 rounded-full text-xs flex items-center justify-center font-semibold shrink-0',
                step === s.id ? 'bg-teal-600 text-white' :
                s.id < step ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-400'
              )}>
                {s.id < step ? '✓' : s.id}
              </span>
              <span className="hidden sm:inline">{s.label}</span>
              <span className="sm:hidden">{s.short}</span>
              {i < STEPS.length - 1 && <ChevronRight className="w-3.5 h-3.5 text-slate-300 ml-1" />}
            </button>
          ))}
        </div>
      </div>

      {/* ── Panel content ── */}
      <div className="p-6 max-w-4xl space-y-6">

        {/* ══ PANEL 1: Source Setup ══════════════════════════════════════════ */}
        {step === 1 && (
          <div className="space-y-5">
            <PanelCard title="Source Book & Document" icon={<BookOpen className="w-4 h-4" />}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Source Book</label>
                  <select
                    value={selectedBookId}
                    onChange={e => { setSelectedBookId(e.target.value); setSelectedDocId('') }}
                    className="w-full text-sm border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="">— No book selected —</option>
                    {books.map(b => <option key={b.id} value={b.id}>{b.title}{b.abbreviation ? ` [${b.abbreviation}]` : ''}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Source Document (optional)</label>
                  <select
                    value={selectedDocId}
                    onChange={e => setSelectedDocId(e.target.value)}
                    disabled={!selectedBookId || documents.length === 0}
                    className="w-full text-sm border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500 disabled:opacity-50"
                  >
                    <option value="">— None —</option>
                    {documents.map(d => <option key={d.id} value={d.id}>{d.file_name}</option>)}
                  </select>
                </div>
              </div>
            </PanelCard>

            <PanelCard title="Location & Citation" icon={<FileText className="w-4 h-4" />}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input label="Chapter" value={chapter} onChange={e => setChapter(e.target.value)} placeholder="e.g. Chapter 12: Pulmonary Vascular Disease" className="col-span-2" />
                <Input label="Section Title" value={sectionTitle} onChange={e => setSectionTitle(e.target.value)} />
                <Input label="Subsection Title" value={subsectionTitle} onChange={e => setSubsectionTitle(e.target.value)} />
                <Input label="Page Start" type="number" value={pageStart} onChange={e => setPageStart(e.target.value)} />
                <Input label="Page End" type="number" value={pageEnd} onChange={e => setPageEnd(e.target.value)} />
              </div>
              {citationLabel && (
                <div className="mt-3 inline-flex items-center gap-2 bg-teal-50 text-teal-700 border border-teal-200 px-3 py-1.5 rounded-lg text-sm font-medium">
                  <FileText className="w-3.5 h-3.5" />
                  {citationLabel}
                </div>
              )}
            </PanelCard>

            <div className="flex justify-end">
              <Button onClick={() => setStep(2)} icon={<ChevronRight className="w-4 h-4" />}>
                Next: OCR Text
              </Button>
            </div>
          </div>
        )}

        {/* ══ PANEL 2: OCR Text ═════════════════════════════════════════════ */}
        {step === 2 && (
          <div className="space-y-5">
            <PanelCard title="Paste OCR Text" icon={<ClipboardPaste className="w-4 h-4" />}>
              <Textarea
                label="Raw OCR / Copied Text *"
                value={rawOcrText}
                onChange={e => { setRawOcrText(e.target.value); setCleanedText(''); setShowClean(false) }}
                rows={14}
                placeholder="Paste OCR text from your textbook PDF here. You can paste directly from PDF viewer, OCR software, or typed text."
              />
              <div className="flex items-center gap-3 mt-2">
                <span className="text-xs text-slate-400">{wordCount.toLocaleString()} words · {charCount.toLocaleString()} chars</span>
                {tooLong && (
                  <span className="text-xs bg-amber-50 text-amber-700 border border-amber-200 px-2 py-0.5 rounded-full">
                    ⚠ Large text — consider splitting by page range or section
                  </span>
                )}
              </div>
            </PanelCard>

            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={handleCleanPreview} disabled={!rawOcrText.trim()} icon={<Eye className="w-4 h-4" />}>
                Clean OCR Preview
              </Button>
              <Button variant="secondary" onClick={saveAsChunk} loading={savingChunk} disabled={!activeText.trim()} icon={<FileText className="w-4 h-4" />}>
                {savedChunkId ? 'Re-save Source Chunk' : 'Save as Source Chunk'}
              </Button>
              {savedChunkId && <span className="text-xs text-teal-700 bg-teal-50 border border-teal-200 px-2 py-1.5 rounded-lg self-center">✓ Saved as chunk</span>}
            </div>

            {showClean && cleanedText && (
              <PanelCard title="Cleaned Preview (editable)" icon={<Eye className="w-4 h-4" />}>
                <p className="text-xs text-slate-500 mb-2">Whitespace normalized, trailing spaces removed. Factual wording is unchanged. Edit if needed.</p>
                <Textarea
                  value={cleanedText}
                  onChange={e => setCleanedText(e.target.value)}
                  rows={12}
                />
              </PanelCard>
            )}

            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => setStep(1)}>← Back</Button>
              <Button onClick={() => setStep(3)} disabled={!activeText.trim()} icon={<ChevronRight className="w-4 h-4" />}>
                Next: Target Article
              </Button>
            </div>
          </div>
        )}

        {/* ══ PANEL 3: Target Article ═══════════════════════════════════════ */}
        {step === 3 && (
          <div className="space-y-5">
            <PanelCard title="What should this OCR text become?" icon={<FileText className="w-4 h-4" />}>
              <div className="space-y-3">
                {(['ai_suggest', 'new', 'existing'] as TargetMode[]).map(mode => (
                  <label key={mode} className={cn(
                    'flex items-start gap-3 p-3.5 rounded-lg border cursor-pointer transition-colors',
                    targetMode === mode ? 'border-teal-500 bg-teal-50' : 'border-slate-200 hover:border-slate-300'
                  )}>
                    <input type="radio" className="mt-0.5" checked={targetMode === mode} onChange={() => setTargetMode(mode)} />
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        {mode === 'ai_suggest' && 'Let AI determine article title and type'}
                        {mode === 'new' && 'Create a new article'}
                        {mode === 'existing' && 'Add to an existing article'}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {mode === 'ai_suggest' && 'The AI will propose article titles from the OCR text. You review before publishing.'}
                        {mode === 'new' && 'Specify a title and type. Sections and blocks will be created during import.'}
                        {mode === 'existing' && 'Add new facts to an article you already have. Duplicates will be flagged.'}
                      </p>
                    </div>
                  </label>
                ))}
              </div>

              {targetMode === 'existing' && (
                <div className="mt-4">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Select Article</label>
                  <select
                    value={targetArticleId}
                    onChange={e => setTargetArticleId(e.target.value)}
                    className="w-full text-sm border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  >
                    <option value="">— Choose article —</option>
                    {articles.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}
                  </select>
                </div>
              )}

              {targetMode === 'new' && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input label="Article Title *" value={newArticleTitle} onChange={e => setNewArticleTitle(e.target.value)} className="col-span-2" placeholder="e.g. Pulmonary Embolism" />
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Article Type</label>
                    <select value={newArticleTypeSlug} onChange={e => setNewArticleTypeSlug(e.target.value)}
                      className="w-full text-sm border border-slate-200 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500">
                      <option value="">— Select type —</option>
                      {articleTypes.map(t => <option key={t.id} value={t.slug}>{t.name}</option>)}
                    </select>
                  </div>
                  <Input label="System" value={system} onChange={e => setSystem(e.target.value)} placeholder="e.g. Cardiovascular" />
                  <Input label="Region" value={region} onChange={e => setRegion(e.target.value)} placeholder="e.g. Chest" />
                  <div className="flex flex-wrap gap-4 col-span-2">
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={adultRelevance} onChange={e => setAdultRelevance(e.target.checked)} /> Adult</label>
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pediatricRelevance} onChange={e => setPediatricRelevance(e.target.checked)} /> Pediatric</label>
                    <label className="flex items-center gap-2 text-sm text-red-600"><input type="checkbox" checked={emergencyRelevance} onChange={e => setEmergencyRelevance(e.target.checked)} /> Emergency</label>
                  </div>
                </div>
              )}

              <div className="mt-4 text-xs text-slate-500 bg-slate-50 rounded-lg p-3 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                If the OCR text covers multiple diseases or entities, the AI can propose separate articles. Review each proposal independently in Panel 5.
              </div>
            </PanelCard>

            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => setStep(2)}>← Back</Button>
              <Button onClick={() => setStep(4)} disabled={!canProceed(3)} icon={<ChevronRight className="w-4 h-4" />}>
                Next: Process
              </Button>
            </div>
          </div>
        )}

        {/* ══ PANEL 4: Processing Mode ═══════════════════════════════════════ */}
        {step === 4 && (
          <div className="space-y-5">
            {/* Sub-tabs */}
            <div className="flex border-b border-slate-200">
              {[
                { id: 'copy_paste' as const, label: 'Copy-Paste Mode', icon: <ClipboardPaste className="w-4 h-4" /> },
                { id: 'auto' as const, label: 'Automatic AI', icon: <Zap className="w-4 h-4" /> },
              ].map(tab => (
                <button key={tab.id} onClick={() => setProcessingTab(tab.id)}
                  className={cn('flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors',
                    processingTab === tab.id ? 'border-teal-600 text-teal-700' : 'border-transparent text-slate-500 hover:text-slate-700'
                  )}>
                  {tab.icon}{tab.label}
                </button>
              ))}
            </div>

            {/* ─ Copy-paste tab ─ */}
            {processingTab === 'copy_paste' && (
              <div className="space-y-5">
                <PanelCard title="Prompt Options" icon={<FileText className="w-4 h-4" />}>
                  <div className="flex flex-wrap gap-4">
                    {[
                      { key: 'images', label: 'Suggest image placeholders' },
                      { key: 'duplicates', label: 'Flag potential duplicates' },
                      { key: 'conflicts', label: 'Flag potential conflicts' },
                    ].map(opt => (
                      <label key={opt.key} className="flex items-center gap-2 text-sm">
                        <input type="checkbox"
                          checked={promptOptions[opt.key as keyof typeof promptOptions]}
                          onChange={e => setPromptOptions(o => ({ ...o, [opt.key]: e.target.checked }))}
                        />
                        {opt.label}
                      </label>
                    ))}
                  </div>
                  <div className="flex gap-2 mt-4">
                    <Button onClick={handleGeneratePrompt} icon={<RefreshCw className="w-4 h-4" />}>
                      Generate Prompt
                    </Button>
                    {generatedPrompt && (
                      <>
                        <Button variant="secondary" onClick={() => { navigator.clipboard.writeText(generatedPrompt); toast.success('Copied!') }} icon={<Copy className="w-4 h-4" />}>
                          Copy Prompt
                        </Button>
                        <Button variant="secondary" onClick={() => downloadFile(generatedPrompt, 'ocr-lab-prompt.txt', 'text/plain')} icon={<Download className="w-4 h-4" />}>
                          Download .txt
                        </Button>
                      </>
                    )}
                  </div>
                  {generatedPrompt && (
                    <textarea readOnly value={generatedPrompt} rows={6}
                      className="mt-3 w-full text-xs font-mono border border-slate-200 rounded-lg p-3 bg-slate-50 resize-none focus:outline-none" />
                  )}
                </PanelCard>

                <PanelCard title="Paste AI JSON Output" icon={<ClipboardPaste className="w-4 h-4" />}>
                  <p className="text-xs text-slate-500 mb-3">
                    Paste the response from Claude, GPT-4, or Gemini here. The app validates the schema before importing.
                  </p>
                  <Textarea
                    value={jsonInput}
                    onChange={e => { setJsonInput(e.target.value); setValidationErrors([]); setValidationOk(false) }}
                    rows={12}
                    placeholder='{"run_title": "...", "proposed_articles": [...], "global_review_flags": []}'
                  />
                  <div className="flex gap-2 mt-3">
                    <Button variant="secondary" onClick={validateJson} icon={<CheckCircle2 className="w-4 h-4" />}>
                      Validate JSON
                    </Button>
                    <Button onClick={handleImport} loading={importing} disabled={!jsonInput.trim()}
                      icon={<Send className="w-4 h-4" />}>
                      Import Drafts
                    </Button>
                  </div>
                  {validationOk && (
                    <div className="mt-3 flex items-center gap-2 text-sm text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                      <CheckCircle2 className="w-4 h-4" /> JSON is valid and ready to import.
                    </div>
                  )}
                  {validationErrors.length > 0 && (
                    <div className="mt-3 bg-red-50 border border-red-200 rounded-lg p-3">
                      <p className="text-sm font-medium text-red-700 mb-1.5">Validation errors:</p>
                      <ul className="text-xs text-red-600 space-y-0.5 list-disc list-inside">
                        {validationErrors.map((e, i) => <li key={i}>{e}</li>)}
                      </ul>
                    </div>
                  )}
                </PanelCard>
              </div>
            )}

            {/* ─ Auto AI tab ─ */}
            {processingTab === 'auto' && (
              <PanelCard title="Automatic AI Conversion" icon={<Zap className="w-4 h-4" />}>
                {!AI_API_ENABLED ? (
                  <div className="space-y-3">
                    <div className="flex items-start gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4">
                      <XCircle className="w-5 h-5 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-medium text-slate-700">Automatic AI is not configured</p>
                        <p className="text-xs text-slate-500 mt-1">
                          Use <strong>Copy-Paste Mode</strong> — generate the prompt, paste it into Claude or GPT, then paste the JSON output back here.
                        </p>
                        <p className="text-xs text-slate-400 mt-2">
                          To enable automatic AI: set <code className="bg-slate-100 px-1 rounded">VITE_ENABLE_AI_API=true</code> and deploy a Supabase Edge Function named <code className="bg-slate-100 px-1 rounded">ocr-lab-ai</code>. See README for instructions. Never put AI API keys in VITE_ variables.
                        </p>
                      </div>
                    </div>
                    <Button variant="secondary" onClick={() => setProcessingTab('copy_paste')}>
                      Switch to Copy-Paste Mode
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-700">
                      ⚠ Automatic AI will call your configured AI backend. Tokens will be consumed. Large OCR text may have significant cost.
                    </div>
                    {!generatedPrompt && (
                      <Button onClick={handleGeneratePrompt} icon={<RefreshCw className="w-4 h-4" />}>
                        Generate Prompt First
                      </Button>
                    )}
                    {generatedPrompt && (
                      <Button onClick={handleAutoRun} loading={autoRunning} icon={<Zap className="w-4 h-4" />}>
                        Run Automatic Conversion
                      </Button>
                    )}
                  </div>
                )}
              </PanelCard>
            )}

            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => setStep(3)}>← Back</Button>
              {currentRun && (
                <Button onClick={() => setStep(5)} icon={<ChevronRight className="w-4 h-4" />}>
                  Review Drafts →
                </Button>
              )}
            </div>
          </div>
        )}

        {/* ══ PANEL 5: Review ═══════════════════════════════════════════════ */}
        {step === 5 && (
          <div className="space-y-5">
            {/* Stats bar */}
            {draftFacts.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { label: 'Total', value: globalStats.total, color: 'text-slate-700' },
                  { label: 'Supported', value: globalStats.supported, color: 'text-teal-700' },
                  { label: 'Review', value: globalStats.needs_review, color: 'text-amber-700' },
                  { label: 'Unsupported', value: globalStats.unsupported, color: 'text-red-700' },
                  { label: 'Published', value: globalStats.approved, color: 'text-teal-700' },
                ].map(s => (
                  <div key={s.label} className="bg-white rounded-lg border border-slate-200 p-3 text-center">
                    <p className={`text-2xl font-bold ${s.color}`}>{s.value}</p>
                    <p className="text-xs text-slate-500">{s.label}</p>
                  </div>
                ))}
              </div>
            )}

            {proposals.length === 0 ? (
              <div className="text-center py-12 text-sm text-slate-400">
                No import yet. Go back to Panel 4 and import AI output.
              </div>
            ) : (
              proposals.map(proposal => {
                const stats = statsForProposal(proposal.id)
                const proposalFacts = draftFacts.filter(f => f.proposed_article_id === proposal.target_article_id)
                const targetArticle = articles.find(a => a.id === proposal.target_article_id)

                return (
                  <div key={proposal.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    {/* Proposal header */}
                    <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-semibold text-slate-900">{proposal.proposed_title}</h3>
                          {proposal.proposed_article_type && (
                            <span className="text-xs bg-teal-50 text-teal-700 border border-teal-200 px-2 py-0.5 rounded-full">
                              {proposal.proposed_article_type}
                            </span>
                          )}
                          <span className={`text-xs border px-2 py-0.5 rounded-full ${STATUS_COLORS[proposal.status] || ''}`}>
                            {proposal.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {stats.total} facts · {stats.supported} supported · {stats.needs_review} need review · {stats.unsupported} unsupported
                        </p>
                      </div>
                      {targetArticle && (
                        <button
                          onClick={() => navigate(`/articles/${targetArticle.slug}`)}
                          className="text-xs text-teal-600 hover:text-teal-700 flex items-center gap-1 shrink-0"
                        >
                          Open article <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {/* Facts */}
                    <div className="divide-y divide-slate-100">
                      {proposalFacts.length === 0 ? (
                        <p className="px-5 py-4 text-sm text-slate-400">No facts for this proposal.</p>
                      ) : (
                        proposalFacts.map(fact => (
                          <FactReviewRow
                            key={fact.id}
                            fact={fact}
                            showEvidence={expandedEvidence.has(fact.id)}
                            onToggleEvidence={() => toggleEvidence(fact.id)}
                            onStatus={(s) => updateFactStatus(fact.id, s)}
                            onPublish={() => publishFact(fact)}
                          />
                        ))
                      )}
                    </div>
                  </div>
                )
              })
            )}

            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => setStep(4)}>← Back</Button>
              <Button onClick={() => setStep(6)} disabled={!currentRun} icon={<ChevronRight className="w-4 h-4" />}>
                Publish →
              </Button>
            </div>
          </div>
        )}

        {/* ══ PANEL 6: Publish ══════════════════════════════════════════════ */}
        {step === 6 && (
          <div className="space-y-5">
            {!currentRun ? (
              <div className="text-center py-12 text-sm text-slate-400">Nothing to publish. Complete an import first.</div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[
                    { label: 'Total facts', value: globalStats.total },
                    { label: 'Eligible to publish', value: globalStats.supported + globalStats.needs_review },
                    { label: 'Unsupported (blocked)', value: globalStats.unsupported },
                    { label: 'Already published', value: globalStats.approved },
                  ].map(s => (
                    <div key={s.label} className="bg-white rounded-lg border border-slate-200 p-4 text-center">
                      <p className="text-2xl font-bold text-slate-900">{s.value}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{s.label}</p>
                    </div>
                  ))}
                </div>

                {globalStats.unsupported > 0 && (
                  <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-700">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{globalStats.unsupported} unsupported fact(s) will not be published. Go to Panel 5 to review them, or reject them explicitly.</span>
                  </div>
                )}

                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900">Publish approved facts to articles</h3>
                    <p className="text-xs text-slate-500">
                      Facts with status <strong>supported</strong> or <strong>needs_review</strong> will be published.
                      Each fact becomes an article block with its citation attached.
                      Article search vectors are updated after publish.
                    </p>
                  </div>

                  {proposals.map(p => (
                    <div key={p.id} className="flex items-center justify-between gap-3 py-2 border-t border-slate-100">
                      <div>
                        <p className="text-sm font-medium text-slate-800">{p.proposed_title}</p>
                        <p className="text-xs text-slate-400">{p.proposed_article_type}</p>
                      </div>
                      {p.target_article_id && (
                        <button onClick={() => navigate(`/articles/${articles.find(a => a.id === p.target_article_id)?.slug}`)}
                          className="text-xs text-teal-600 hover:underline flex items-center gap-1">
                          Open <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}

                  <Button
                    onClick={publishAllApproved}
                    loading={publishing}
                    icon={<Send className="w-4 h-4" />}
                    className="w-full sm:w-auto"
                  >
                    Publish All Approved Facts
                  </Button>
                  {publishedCount > 0 && (
                    <p className="text-sm text-teal-700">✓ {publishedCount} fact(s) published this session</p>
                  )}
                </div>

                <div className="text-xs text-slate-400 bg-slate-50 rounded-lg p-3 space-y-1">
                  <p>• Unsupported facts are blocked from publishing unless manually overridden in Panel 5.</p>
                  <p>• Published facts appear in the article reader immediately.</p>
                  <p>• Citations and evidence text are preserved in each block citation.</p>
                  <p>• The full OCR run is saved under OCR Lab history (ingestion jobs).</p>
                </div>
              </>
            )}

            <div className="flex justify-between">
              <Button variant="secondary" onClick={() => setStep(5)}>← Back to Review</Button>
              <Button variant="secondary" onClick={() => navigate('/review')}>
                Go to Review Center
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

function PanelCard({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 bg-slate-50 border-b border-slate-200">
        <span className="text-slate-400">{icon}</span>
        <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      </div>
      <div className="p-5">{children}</div>
    </div>
  )
}

interface FactReviewRowProps {
  fact: DraftFact
  showEvidence: boolean
  onToggleEvidence: () => void
  onStatus: (s: DraftFactStatus) => void
  onPublish: () => void
}

function FactReviewRow({ fact, showEvidence, onToggleEvidence, onStatus, onPublish }: FactReviewRowProps) {
  const isPublished = fact.verification_status === 'approved'
  const isUnsupported = fact.verification_status === 'unsupported'
  const isRejected = fact.verification_status === 'rejected'

  return (
    <div className={cn('px-5 py-4 transition-colors', isPublished ? 'bg-teal-50/30' : isRejected ? 'bg-slate-50/60 opacity-60' : '')}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-xs text-slate-400">{fact.proposed_section_title}</span>
            {fact.label_type && (
              <span className="text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded border border-slate-200">{fact.label_type}</span>
            )}
            {fact.citation_label && (
              <span className="text-[10px] text-teal-600 bg-teal-50 border border-teal-200 px-1.5 py-0.5 rounded">{fact.citation_label}</span>
            )}
            <span className={`text-[10px] border px-1.5 py-0.5 rounded ${STATUS_COLORS[fact.verification_status] || ''}`}>
              {fact.verification_status}
            </span>
          </div>
          <p className="text-sm text-slate-800 leading-relaxed">{fact.proposed_block_content}</p>

          {fact.review_note && (
            <p className="text-xs text-amber-700 mt-1">⚑ {fact.review_note}</p>
          )}
          {fact.possible_duplicate_of && (
            <p className="text-xs text-purple-700 mt-0.5">Possible duplicate of: {fact.possible_duplicate_of}</p>
          )}
          {fact.possible_conflict_with && (
            <p className="text-xs text-orange-700 mt-0.5">Possible conflict with: {fact.possible_conflict_with}</p>
          )}

          {showEvidence && fact.evidence_text && (
            <div className="mt-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 italic leading-relaxed">
              {fact.evidence_text}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-1 shrink-0 items-end">
          {/* Action buttons */}
          <div className="flex gap-1 flex-wrap justify-end">
            <button onClick={onToggleEvidence}
              className="text-[10px] px-2 py-1 rounded border border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-700">
              {showEvidence ? 'Hide' : 'Evidence'}
            </button>
            {!isPublished && !isRejected && (
              <>
                {!isUnsupported && (
                  <button onClick={onPublish}
                    className="text-[10px] px-2 py-1 rounded border border-teal-200 text-teal-700 bg-teal-50 hover:bg-teal-100">
                    Publish
                  </button>
                )}
                <button onClick={() => onStatus('supported')}
                  className="text-[10px] px-2 py-1 rounded border border-teal-200 text-teal-700 hover:bg-teal-50">
                  ✓ Support
                </button>
                <button onClick={() => onStatus('needs_review')}
                  className="text-[10px] px-2 py-1 rounded border border-amber-200 text-amber-700 hover:bg-amber-50">
                  Flag
                </button>
                <button onClick={() => onStatus('unsupported')}
                  className="text-[10px] px-2 py-1 rounded border border-red-200 text-red-700 hover:bg-red-50">
                  Unsupported
                </button>
                <button onClick={() => onStatus('duplicate_candidate')}
                  className="text-[10px] px-2 py-1 rounded border border-purple-200 text-purple-700 hover:bg-purple-50">
                  Duplicate
                </button>
              </>
            )}
            {!isPublished && (
              <button onClick={() => onStatus('rejected')}
                className="text-[10px] px-2 py-1 rounded border border-slate-200 text-slate-500 hover:bg-slate-50">
                Reject
              </button>
            )}
            {isPublished && (
              <span className="text-[10px] text-teal-600 flex items-center gap-0.5">
                <CheckCircle2 className="w-3 h-3" /> Published
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
