import type { DraftFact } from '@/types/database'

export function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function escapeCsv(val: string | null | undefined): string {
  if (!val) return ''
  const str = String(val)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function exportDraftFactsCsv(facts: DraftFact[], jobTitle: string) {
  const headers = [
    'Section', 'Content', 'Block Type', 'Label Type', 'Status',
    'Citation', 'Page Start', 'Page End',
    'Evidence Text', 'Possible Duplicate Of', 'Possible Conflict With', 'Review Note'
  ]

  const rows = facts.map(f => [
    escapeCsv(f.proposed_section_title),
    escapeCsv(f.proposed_block_content),
    'bullet',
    escapeCsv(f.label_type),
    escapeCsv(f.verification_status),
    escapeCsv(f.citation_label),
    f.page_start?.toString() || '',
    f.page_end?.toString() || '',
    escapeCsv(f.evidence_text),
    escapeCsv(f.possible_duplicate_of),
    escapeCsv(f.possible_conflict_with),
    escapeCsv(f.review_note),
  ])

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
  const slug = jobTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)
  downloadFile(csv, `review-${slug}.csv`, 'text/csv')
}
