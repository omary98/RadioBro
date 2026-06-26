import { z } from 'zod'

const aliasTypeValues = ['synonym', 'abbreviation', 'search_phrase', 'clinical_presentation'] as const
const labelTypeValues = ['high_yield', 'pitfall', 'emergency', 'classic_sign', 'differential', 'reporting', 'protocol', 'management', 'pediatric', 'adult', 'anatomy', 'procedure', 'complication', 'mimic'] as const
const draftStatusValues = ['approved', 'needs_review', 'unsupported', 'conflict', 'duplicate_candidate', 'rejected'] as const

export const ingestionImportSchema = z.object({
  article_title: z.string().min(1, 'article_title is required'),
  article_type: z.string().min(1, 'article_type is required'),
  source: z.object({
    book_abbreviation: z.string().optional(),
    book_title: z.string().optional(),
    edition: z.string().optional(),
    year: z.number().optional(),
  }),
  source_chunk_metadata: z.object({
    chapter: z.string().optional(),
    section_title: z.string().optional(),
    subsection_title: z.string().optional(),
    page_start: z.number().optional(),
    page_end: z.number().optional(),
    location_label: z.string().optional(),
  }),
  proposed_aliases: z.array(z.object({
    alias: z.string().min(1),
    alias_type: z.enum(aliasTypeValues),
  })).optional(),
  proposed_tags: z.array(z.string()).optional(),
  proposed_sections: z.array(z.string()).optional(),
  facts: z.array(z.object({
    proposed_section_title: z.string().min(1, 'proposed_section_title is required'),
    proposed_bullet: z.string().min(1, 'proposed_bullet is required'),
    evidence_text: z.string().min(1, 'evidence_text is required — no unsupported facts allowed'),
    citation_label: z.string().min(1, 'citation_label is required'),
    page_start: z.number().optional(),
    page_end: z.number().optional(),
    verification_status: z.enum(draftStatusValues),
    label_type: z.enum(labelTypeValues).optional(),
    notes: z.string().optional(),
    possible_duplicate_of: z.string().nullable().optional(),
    possible_conflict_with: z.string().nullable().optional(),
  })).min(1, 'At least one fact is required'),
  suggested_images: z.array(z.object({
    section_title: z.string().min(1),
    suggested_image_text: z.string().min(1),
    caption: z.string(),
    citation_label: z.string(),
  })).optional(),
})

export type ValidatedIngestionImport = z.infer<typeof ingestionImportSchema>

export function validateIngestionJson(raw: unknown): { success: true; data: ValidatedIngestionImport } | { success: false; errors: string[] } {
  const result = ingestionImportSchema.safeParse(raw)
  if (result.success) return { success: true, data: result.data }
  const errors = result.error.issues.map(e => `${e.path.map(String).join('.')}: ${e.message}`)
  return { success: false, errors }
}
