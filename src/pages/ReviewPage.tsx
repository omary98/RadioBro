import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, Copy, CheckCircle2, XCircle, Flag, Eye, EyeOff } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useAuthStore } from '@/store/authStore'
import type { ArticleBlock, MergeConflict, DraftFact, DraftFactStatus } from '@/types/database'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/layout/PageHeader'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/Tabs'
import { VerificationBadge } from '@/components/ui/Badge'
import toast from 'react-hot-toast'
import { cn } from '@/lib/utils/cn'

interface BlockWithContext extends ArticleBlock {
  article_title?: string
  article_slug?: string
  section_title?: string
}

export function ReviewPage() {
  const { user } = useAuthStore()
  const [searchParams, setSearchParams] = useSearchParams()
  const [tab, setTab] = useState(searchParams.get('tab') || 'unsupported')
  const [unsupportedBlocks, setUnsupportedBlocks] = useState<BlockWithContext[]>([])
  const [conflicts, setConflicts] = useState<MergeConflict[]>([])
  const [duplicates, setDuplicates] = useState<DraftFact[]>([])
  const [flaggedFacts, setFlaggedFacts] = useState<DraftFact[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadAll()
  }, [user])

  useEffect(() => {
    setSearchParams({ tab }, { replace: true })
  }, [tab])

  async function loadAll() {
    setLoading(true)
    try {
      const [unsRes, conflictRes, dupRes, flaggedRes] = await Promise.all([
        supabase
          .from('article_blocks')
          .select(`
            *,
            article_sections!inner(
              title,
              articles!inner(id, title, slug, user_id)
            )
          `)
          .eq('article_sections.articles.user_id', user!.id)
          .in('verification_status', ['unsupported', 'needs_review', 'conflict']),
        supabase
          .from('merge_conflicts')
          .select('*')
          .eq('user_id', user!.id)
          .eq('status', 'unresolved')
          .order('created_at', { ascending: false }),
        supabase
          .from('draft_facts')
          .select('*')
          .eq('user_id', user!.id)
          .eq('verification_status', 'duplicate_candidate')
          .order('created_at', { ascending: false }),
        supabase
          .from('draft_facts')
          .select('*')
          .eq('user_id', user!.id)
          .eq('verification_status', 'needs_review')
          .not('review_note', 'is', null)
          .order('created_at', { ascending: false }),
      ])

      if (unsRes.data) {
        setUnsupportedBlocks(unsRes.data.map(b => ({
          ...b,
          article_title: (b.article_sections as { articles?: { title: string; slug: string } } | undefined)?.articles?.title,
          article_slug: (b.article_sections as { articles?: { title: string; slug: string } } | undefined)?.articles?.slug,
          section_title: (b.article_sections as { title?: string } | undefined)?.title,
        })))
      }
      if (conflictRes.data) setConflicts(conflictRes.data)
      if (dupRes.data) setDuplicates(dupRes.data)
      if (flaggedRes.data) setFlaggedFacts(flaggedRes.data)
    } finally {
      setLoading(false)
    }
  }

  async function resolveBlock(blockId: string, status: 'supported' | 'unsupported') {
    await supabase.from('article_blocks').update({ verification_status: status }).eq('id', blockId)
    setUnsupportedBlocks(bs => bs.filter(b => b.id !== blockId))
    toast.success(status === 'supported' ? 'Marked as supported' : 'Kept as unsupported')
  }

  async function resolveConflict(conflictId: string, status: MergeConflict['status']) {
    await supabase.from('merge_conflicts').update({ status }).eq('id', conflictId)
    setConflicts(cs => cs.filter(c => c.id !== conflictId))
    toast.success('Conflict resolved')
  }

  async function resolveDuplicate(factId: string, action: 'approve' | 'reject') {
    const newStatus = action === 'approve' ? 'approved' : 'rejected'
    await supabase.from('draft_facts').update({ verification_status: newStatus }).eq('id', factId)
    setDuplicates(ds => ds.filter(d => d.id !== factId))
    toast.success(action === 'approve' ? 'Kept as separate fact' : 'Rejected duplicate')
  }

  async function resolveFlagged(factId: string, status: DraftFactStatus) {
    await supabase.from('draft_facts').update({ verification_status: status }).eq('id', factId)
    setFlaggedFacts(fs => fs.filter(f => f.id !== factId))
    toast.success('Updated')
  }

  const needsReview = unsupportedBlocks.filter(b => b.verification_status === 'needs_review')
  const unsupported = unsupportedBlocks.filter(b => b.verification_status === 'unsupported')
  const conflictBlocks = unsupportedBlocks.filter(b => b.verification_status === 'conflict')
  const ocrFlagged = flaggedFacts.filter(f => f.review_note?.toLowerCase().includes('ocr') || f.review_note?.toLowerCase().includes('unclear'))
  const inferenceFlagged = flaggedFacts.filter(f => f.review_note?.toLowerCase().includes('inference') || f.review_note?.toLowerCase().includes('inferred'))
  const contextFlagged = flaggedFacts.filter(f => f.review_note?.toLowerCase().includes('missing') || f.review_note?.toLowerCase().includes('context'))
  const otherFlagged = flaggedFacts.filter(f =>
    !ocrFlagged.includes(f) && !inferenceFlagged.includes(f) && !contextFlagged.includes(f)
  )

  return (
    <div className="min-h-screen bg-slate-50">
      <PageHeader
        title="Review Center"
        description="Resolve unsupported facts, conflicts, and duplicate candidates"
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="px-6 bg-white border-b border-slate-200">
          <TabsTrigger value="unsupported">
            Unsupported {unsupported.length > 0 && <span className="ml-1 text-[10px] bg-red-100 text-red-700 px-1 rounded">{unsupported.length}</span>}
          </TabsTrigger>
          <TabsTrigger value="review">
            Needs Review {needsReview.length > 0 && <span className="ml-1 text-[10px] bg-amber-100 text-amber-700 px-1 rounded">{needsReview.length}</span>}
          </TabsTrigger>
          <TabsTrigger value="conflicts">
            Conflicts {conflictBlocks.length + conflicts.length > 0 && <span className="ml-1 text-[10px] bg-orange-100 text-orange-700 px-1 rounded">{conflictBlocks.length + conflicts.length}</span>}
          </TabsTrigger>
          <TabsTrigger value="duplicates">
            Duplicates {duplicates.length > 0 && <span className="ml-1 text-[10px] bg-purple-100 text-purple-700 px-1 rounded">{duplicates.length}</span>}
          </TabsTrigger>
          <TabsTrigger value="flagged">
            Flagged {flaggedFacts.length > 0 && <span className="ml-1 text-[10px] bg-slate-100 text-slate-700 px-1 rounded">{flaggedFacts.length}</span>}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="unsupported" className="p-6 max-w-3xl">
          {loading ? <p className="text-sm text-slate-400">Loading…</p> : unsupported.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-6 h-6" />}
              title="No unsupported blocks"
              description="All published facts have supporting evidence."
            />
          ) : (
            <div className="space-y-3">
              {unsupported.map(block => (
                <ReviewBlockCard
                  key={block.id}
                  block={block}
                  onResolve={resolveBlock}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="review" className="p-6 max-w-3xl">
          {loading ? <p className="text-sm text-slate-400">Loading…</p> : needsReview.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-6 h-6" />}
              title="Nothing needs review"
              description="All blocks have been reviewed."
            />
          ) : (
            <div className="space-y-3">
              {needsReview.map(block => (
                <ReviewBlockCard key={block.id} block={block} onResolve={resolveBlock} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="conflicts" className="p-6 max-w-3xl">
          {loading ? <p className="text-sm text-slate-400">Loading…</p> : (conflictBlocks.length + conflicts.length) === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-6 h-6" />}
              title="No conflicts"
              description="No conflicting facts detected."
            />
          ) : (
            <div className="space-y-3">
              {conflictBlocks.map(block => (
                <ReviewBlockCard key={block.id} block={block} onResolve={resolveBlock} />
              ))}
              {conflicts.map(conflict => (
                <div key={conflict.id} className="bg-white rounded-lg border border-orange-200 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-orange-500 shrink-0" />
                    <p className="text-sm font-medium text-slate-800">{conflict.conflict_type}</p>
                    <span className="text-xs text-orange-600 font-medium">Unresolved</span>
                  </div>
                  {conflict.description && <p className="text-sm text-slate-600">{conflict.description}</p>}
                  <div className="flex gap-2 pt-1">
                    <Button size="xs" variant="secondary" onClick={() => resolveConflict(conflict.id, 'kept_separate')}>
                      Keep Both
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => resolveConflict(conflict.id, 'merged')}>
                      Mark Merged
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => resolveConflict(conflict.id, 'rejected')}>
                      Reject
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="duplicates" className="p-6 max-w-3xl">
          {loading ? <p className="text-sm text-slate-400">Loading…</p> : duplicates.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="w-6 h-6" />}
              title="No duplicate candidates"
              description="No potential duplicates detected."
            />
          ) : (
            <div className="space-y-3">
              {duplicates.map(fact => (
                <div key={fact.id} className="bg-white rounded-lg border border-purple-200 p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <Copy className="w-4 h-4 text-purple-500 shrink-0" />
                    <VerificationBadge status="duplicate_candidate" />
                  </div>
                  <p className="text-sm text-slate-800">{fact.proposed_block_content}</p>
                  {fact.possible_duplicate_of && (
                    <p className="text-xs text-slate-500">Possible duplicate of: <em>{fact.possible_duplicate_of}</em></p>
                  )}
                  {fact.evidence_text && (
                    <blockquote className="pl-2 border-l-2 border-slate-200 text-xs text-slate-500 italic">
                      {fact.evidence_text}
                    </blockquote>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button size="xs" variant="secondary" onClick={() => resolveDuplicate(fact.id, 'approve')}>
                      Keep Separate
                    </Button>
                    <Button size="xs" variant="ghost" onClick={() => resolveDuplicate(fact.id, 'reject')}>
                      Reject Duplicate
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="flagged" className="p-6 max-w-3xl">
          {loading ? <p className="text-sm text-slate-400">Loading…</p> : flaggedFacts.length === 0 ? (
            <EmptyState
              icon={<Flag className="w-6 h-6" />}
              title="No flagged facts"
              description="No OCR unclear, inference needed, or missing context flags."
            />
          ) : (
            <div className="space-y-4">
              {ocrFlagged.length > 0 && (
                <FlagGroup title="OCR Unclear" color="orange" facts={ocrFlagged} onResolve={resolveFlagged} />
              )}
              {inferenceFlagged.length > 0 && (
                <FlagGroup title="Inference Needed" color="amber" facts={inferenceFlagged} onResolve={resolveFlagged} />
              )}
              {contextFlagged.length > 0 && (
                <FlagGroup title="Missing Context" color="slate" facts={contextFlagged} onResolve={resolveFlagged} />
              )}
              {otherFlagged.length > 0 && (
                <FlagGroup title="Other Flags" color="blue" facts={otherFlagged} onResolve={resolveFlagged} />
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

const FLAG_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  orange: { bg: 'bg-orange-50', text: 'text-orange-800', border: 'border-orange-200' },
  amber:  { bg: 'bg-amber-50',  text: 'text-amber-800',  border: 'border-amber-200' },
  slate:  { bg: 'bg-slate-50',  text: 'text-slate-700',  border: 'border-slate-200' },
  blue:   { bg: 'bg-blue-50',   text: 'text-blue-800',   border: 'border-blue-200' },
}

function FlagGroup({
  title, color, facts, onResolve,
}: { title: string; color: string; facts: DraftFact[]; onResolve: (id: string, s: DraftFactStatus) => void }) {
  const c = FLAG_COLORS[color] || FLAG_COLORS.slate
  return (
    <div>
      <h3 className={cn('text-xs font-semibold uppercase tracking-wide px-2 py-1.5 rounded mb-2 border', c.bg, c.text, c.border)}>
        {title} ({facts.length})
      </h3>
      <div className="space-y-2">
        {facts.map(fact => (
          <FlaggedFactCard key={fact.id} fact={fact} onResolve={onResolve} />
        ))}
      </div>
    </div>
  )
}

function FlaggedFactCard({ fact, onResolve }: { fact: DraftFact; onResolve: (id: string, s: DraftFactStatus) => void }) {
  const [showEvidence, setShowEvidence] = useState(false)
  return (
    <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-2">
      <p className="text-sm text-slate-800">{fact.proposed_block_content}</p>
      <div className="flex items-center gap-2 text-xs flex-wrap">
        <span className="font-medium text-slate-500">{fact.proposed_section_title}</span>
        {fact.citation_label && <span className="text-teal-700">{fact.citation_label}</span>}
        <VerificationBadge status={fact.verification_status} />
      </div>
      {fact.review_note && (
        <p className="text-xs text-amber-700 bg-amber-50 rounded px-2 py-1">
          <AlertTriangle className="w-3 h-3 inline mr-1" />
          {fact.review_note}
        </p>
      )}
      {fact.evidence_text && (
        <div>
          <button onClick={() => setShowEvidence(v => !v)} className="text-xs text-teal-700 hover:underline flex items-center gap-1">
            {showEvidence ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {showEvidence ? 'Hide evidence' : 'Show evidence'}
          </button>
          {showEvidence && (
            <blockquote className="mt-1 pl-2 border-l-2 border-slate-300 text-xs text-slate-600 italic">
              {fact.evidence_text}
            </blockquote>
          )}
        </div>
      )}
      <div className="flex gap-2 border-t border-slate-100 pt-2">
        <Button size="xs" variant="secondary" onClick={() => onResolve(fact.id, 'approved')}>Approve</Button>
        <Button size="xs" variant="ghost" onClick={() => onResolve(fact.id, 'unsupported')}>Unsupported</Button>
        <Button size="xs" variant="ghost" onClick={() => onResolve(fact.id, 'rejected')} icon={<XCircle className="w-3 h-3" />}>Reject</Button>
      </div>
    </div>
  )
}

function ReviewBlockCard({ block, onResolve }: { block: BlockWithContext; onResolve: (id: string, status: 'supported' | 'unsupported') => void }) {
  const [showEvidence, setShowEvidence] = useState(false)
  const citations = block.block_citations || []

  return (
    <div className={cn(
      'bg-white rounded-lg border p-3 space-y-2',
      block.verification_status === 'unsupported' && 'border-red-200',
      block.verification_status === 'needs_review' && 'border-amber-200',
      block.verification_status === 'conflict' && 'border-orange-200',
    )}>
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            {block.article_title && (
              <span className="text-xs font-medium text-teal-700">{block.article_title}</span>
            )}
            {block.section_title && (
              <span className="text-[10px] text-slate-400">› {block.section_title}</span>
            )}
            <VerificationBadge status={block.verification_status} />
          </div>
          <p className="text-sm text-slate-800">{block.content}</p>
        </div>
      </div>

      {citations.length > 0 && (
        <div>
          <button onClick={() => setShowEvidence(v => !v)} className="text-xs text-teal-700 hover:underline">
            {showEvidence ? 'Hide' : 'Show'} citation & evidence
          </button>
          {showEvidence && citations.map(c => (
            <div key={c.id} className="mt-1 p-2 bg-slate-50 rounded text-xs space-y-1">
              <p className="font-medium text-slate-700">{c.citation_label}</p>
              {c.evidence_text && (
                <blockquote className="pl-2 border-l-2 border-slate-300 text-slate-600 italic">{c.evidence_text}</blockquote>
              )}
            </div>
          ))}
        </div>
      )}

      {citations.length === 0 && (
        <p className="text-xs text-red-600">No citations — evidence missing</p>
      )}

      <div className="flex gap-2 pt-1 border-t border-slate-100">
        <Button size="xs" variant="secondary" onClick={() => onResolve(block.id, 'supported')} icon={<CheckCircle2 className="w-3 h-3" />}>
          Mark Supported
        </Button>
        <Button size="xs" variant="ghost" onClick={() => onResolve(block.id, 'unsupported')} icon={<XCircle className="w-3 h-3" />}>
          Keep Unsupported
        </Button>
      </div>
    </div>
  )
}
