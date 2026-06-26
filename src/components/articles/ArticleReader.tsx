import { useState } from 'react'
import { ChevronDown, ChevronRight, Image as ImageIcon } from 'lucide-react'
import type { ArticleSection, ArticleBlock, ArticleImage } from '@/types/database'
import { LabelBadge, VerificationBadge } from '@/components/ui/Badge'
import { CitationChip } from '@/components/ui/CitationChip'
import { cn } from '@/lib/utils/cn'

interface ArticleReaderProps {
  article: unknown
  sections: ArticleSection[]
  images: ArticleImage[]
  showLabels?: boolean
  showVerification?: boolean
  imageUrls: Record<string, string>
}

export function ArticleReader({
  article: _article,
  sections,
  images,
  showLabels = true,
  showVerification = false,
  imageUrls,
}: ArticleReaderProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const topLevel = sections.filter(s => !s.parent_section_id)

  function toggle(id: string) {
    setCollapsed(prev => {
      const n = new Set(prev)
      if (n.has(id)) { n.delete(id) } else { n.add(id) }
      return n
    })
  }

  function getSectionImages(sectionId: string) {
    return images.filter(img => img.section_id === sectionId)
  }

  return (
    <div className="space-y-1">
      {topLevel.map(section => (
        <SectionBlock
          key={section.id}
          section={section}
          allSections={sections}
          collapsed={collapsed}
          onToggle={toggle}
          getSectionImages={getSectionImages}
          showLabels={showLabels}
          showVerification={showVerification}
          imageUrls={imageUrls}
          depth={0}
        />
      ))}
    </div>
  )
}

interface SectionBlockProps {
  section: ArticleSection
  allSections: ArticleSection[]
  collapsed: Set<string>
  onToggle: (id: string) => void
  getSectionImages: (sectionId: string) => ArticleImage[]
  showLabels: boolean
  showVerification: boolean
  imageUrls: Record<string, string>
  depth: number
}

function SectionBlock({
  section,
  allSections,
  collapsed,
  onToggle,
  getSectionImages,
  showLabels,
  showVerification,
  imageUrls,
  depth,
}: SectionBlockProps) {
  const isCollapsed = collapsed.has(section.id)
  const children = allSections.filter(s => s.parent_section_id === section.id)
  const blocks = section.article_blocks || []
  const sectionImages = getSectionImages(section.id)
  const isEmpty = blocks.length === 0 && children.length === 0 && sectionImages.length === 0

  if (!section.is_visible && isEmpty) return null

  const headingClass = depth === 0
    ? 'text-base font-semibold text-slate-900'
    : 'text-sm font-semibold text-slate-700'

  return (
    <div className={cn('', depth === 0 && 'border-b border-slate-100 last:border-0')}>
      <button
        onClick={() => onToggle(section.id)}
        className={cn(
          'w-full flex items-center gap-2 text-left py-2.5 group hover:bg-slate-50/60 rounded transition-colors',
          depth === 0 ? 'px-0' : 'px-2',
        )}
      >
        {isCollapsed
          ? <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          : <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
        <span className={headingClass}>{section.title}</span>
        {isEmpty && <span className="text-xs text-slate-300 ml-auto">empty</span>}
      </button>

      {!isCollapsed && (
        <div className={cn('pb-2', depth === 0 ? 'pl-5' : 'pl-7')}>
          {/* Blocks */}
          {blocks.length > 0 && (
            <div className="space-y-0.5">
              {[...blocks]
                .sort((a, b) => a.order_index - b.order_index)
                .map(block => (
                  <BlockRenderer
                    key={block.id}
                    block={block}
                    showLabels={showLabels}
                    showVerification={showVerification}
                  />
                ))}
            </div>
          )}

          {/* Images */}
          {sectionImages.length > 0 && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {sectionImages.map(img => (
                <ImageEntry key={img.id} image={img} url={imageUrls[img.id]} />
              ))}
            </div>
          )}

          {/* Child sections */}
          {children.map(child => (
            <SectionBlock
              key={child.id}
              section={child}
              allSections={allSections}
              collapsed={collapsed}
              onToggle={onToggle}
              getSectionImages={getSectionImages}
              showLabels={showLabels}
              showVerification={showVerification}
              imageUrls={imageUrls}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function BlockRenderer({ block, showLabels, showVerification }: {
  block: ArticleBlock
  showLabels: boolean
  showVerification: boolean
}) {
  const citations = block.block_citations || []

  if (block.block_type === 'bullet') {
    return (
      <div className="flex items-start gap-2 py-0.5 group">
        <span className="mt-2 w-1 h-1 rounded-full bg-slate-400 shrink-0" />
        <div className="flex-1 text-sm text-slate-700 leading-relaxed">
          {block.content}
          {showLabels && block.label_type && (
            <span className="ml-1.5">
              <LabelBadge label={block.label_type} />
            </span>
          )}
          {showVerification && block.verification_status !== 'supported' && (
            <span className="ml-1.5">
              <VerificationBadge status={block.verification_status} />
            </span>
          )}
          {citations.map(c => (
            <CitationChip key={c.id} citation={c} inline />
          ))}
        </div>
      </div>
    )
  }

  if (block.block_type === 'paragraph') {
    return (
      <p className="text-sm text-slate-700 leading-relaxed py-1">
        {block.content}
        {citations.map(c => (
          <CitationChip key={c.id} citation={c} inline />
        ))}
      </p>
    )
  }

  if (block.block_type === 'heading') {
    return (
      <h4 className="text-sm font-semibold text-slate-700 mt-2 mb-1">{block.content}</h4>
    )
  }

  if (block.block_type === 'callout') {
    const color = block.label_type === 'emergency'
      ? 'bg-red-50 border-red-200 text-red-800'
      : block.label_type === 'pitfall'
      ? 'bg-amber-50 border-amber-200 text-amber-800'
      : 'bg-blue-50 border-blue-200 text-blue-800'

    return (
      <div className={`rounded-md border px-3 py-2 text-sm my-1 ${color}`}>
        {block.label_type && (
          <span className="font-semibold uppercase text-[10px] tracking-wide block mb-0.5">
            {block.label_type.replace('_', ' ')}
          </span>
        )}
        {block.content}
      </div>
    )
  }

  if (block.block_type === 'checklist') {
    return (
      <div className="flex items-start gap-2 py-0.5">
        <div className="mt-0.5 w-3.5 h-3.5 rounded border border-slate-400 shrink-0" />
        <span className="text-sm text-slate-700">{block.content}</span>
      </div>
    )
  }

  if (block.block_type === 'table' && block.table_data) {
    const tableData = block.table_data as { headers: string[]; rows: string[][] }
    return (
      <div className="overflow-x-auto my-2">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-slate-100">
              {tableData.headers?.map((h, i) => (
                <th key={i} className="border border-slate-200 px-2.5 py-1.5 text-left font-semibold text-slate-700">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tableData.rows?.map((row, ri) => (
              <tr key={ri} className="even:bg-slate-50">
                {row.map((cell, ci) => (
                  <td key={ci} className="border border-slate-200 px-2.5 py-1.5 text-slate-700">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  return null
}

function ImageEntry({ image, url }: { image: ArticleImage; url?: string }) {
  if (!url) {
    return (
      <div className="rounded-md border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center p-4 text-slate-400">
        <ImageIcon className="w-5 h-5 mr-2" />
        <span className="text-xs">{image.file_name || 'Image'}</span>
      </div>
    )
  }

  return (
    <figure className="rounded-md border border-slate-200 overflow-hidden bg-white">
      <img src={url} alt={image.caption || ''} className="w-full object-contain max-h-64" />
      {(image.caption || image.modality) && (
        <figcaption className="px-3 py-2 text-xs text-slate-500 border-t border-slate-100">
          {image.modality && <span className="font-medium text-slate-600">[{image.modality}] </span>}
          {image.caption}
          {image.citation_label && (
            <span className="ml-1 text-slate-400">— {image.citation_label}</span>
          )}
        </figcaption>
      )}
    </figure>
  )
}
