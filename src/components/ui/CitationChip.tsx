import { useState } from 'react'
import { BookOpen, X, ChevronDown, Eye, EyeOff } from 'lucide-react'
import type { BlockCitation } from '@/types/database'
import { cn } from '@/lib/utils/cn'

interface CitationChipProps {
  citation: BlockCitation
  inline?: boolean
}

export function CitationChip({ citation, inline = true }: CitationChipProps) {
  const [open, setOpen] = useState(false)
  const [evidenceVisible, setEvidenceVisible] = useState(false)

  const label = citation.citation_label || 'Ref'
  const pageStr = citation.page_start
    ? `p.${citation.page_start}${citation.page_end && citation.page_end !== citation.page_start ? `–${citation.page_end}` : ''}`
    : null

  return (
    <>
      <button
        onClick={() => setOpen(o => !o)}
        className={cn(
          'citation-chip',
          open && 'bg-slate-200 text-slate-800',
          inline && 'align-baseline',
        )}
        title="View citation"
      >
        <BookOpen className="w-2.5 h-2.5" />
        <span>{label}</span>
        <ChevronDown className={cn('w-2.5 h-2.5 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="mt-1.5 ml-1 p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1.5 relative">
          <button
            onClick={() => setOpen(false)}
            className="absolute top-2 right-2 text-slate-400 hover:text-slate-600"
          >
            <X className="w-3 h-3" />
          </button>

          <div className="font-semibold text-slate-800 pr-5">
            {citation.source_books?.title || label}
          </div>

          {citation.source_books?.edition && (
            <div className="text-slate-500">{citation.source_books.edition}</div>
          )}

          <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-500">
            {citation.chapter && <span>Chapter: {citation.chapter}</span>}
            {citation.section_title && <span>Section: {citation.section_title}</span>}
            {pageStr && <span>{pageStr}</span>}
          </div>

          {citation.confidence && citation.confidence !== 'high' && (
            <div className="text-amber-600 font-medium">
              Confidence: {citation.confidence}
            </div>
          )}

          {citation.evidence_text && (
            <div>
              <button
                onClick={() => setEvidenceVisible(v => !v)}
                className="flex items-center gap-1 text-slate-500 hover:text-slate-700 transition-colors font-medium"
              >
                {evidenceVisible ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                {evidenceVisible ? 'Hide source text' : 'Show source text'}
              </button>

              {evidenceVisible && (
                <blockquote className="mt-1.5 pl-2 border-l-2 border-slate-300 text-slate-600 italic leading-relaxed">
                  {citation.evidence_text}
                </blockquote>
              )}
            </div>
          )}
        </div>
      )}
    </>
  )
}
