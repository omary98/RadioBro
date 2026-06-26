import { z } from 'zod'

const aliasTypeValues = ['synonym', 'abbreviation', 'search_phrase', 'clinical_presentation'] as const
const verificationValues = ['supported', 'needs_review', 'unsupported', 'conflict', 'duplicate_candidate', 'rejected'] as const
const blockTypeValues = ['bullet', 'paragraph', 'table', 'callout', 'checklist', 'heading'] as const
const labelTypeValues = ['high_yield', 'pitfall', 'emergency', 'classic_sign', 'differential', 'reporting', 'protocol', 'management', 'pediatric', 'adult', 'anatomy', 'procedure', 'complication', 'mimic'] as const
const reviewFlagTypeValues = ['ocr_unclear', 'unsupported', 'possible_conflict', 'possible_duplicate', 'inference_needed', 'missing_context'] as const

export const ingestionSchemaV2 = z.object({
  article_title: z.string().min(1, 'article_title is required'),
  article_type: z.string().min(1, 'article_type is required'),

  source: z.object({
    source_book_title: z.string().optional(),
    chapter: z.string().optional(),
    section_title: z.string().optional(),
    page_start: z.number().nullable().optional(),
    page_end: z.number().nullable().optional(),
    citation_label: z.string().min(1, 'citation_label in source is required'),
  }),

  proposed_aliases: z.array(z.object({
    alias: z.string().min(1),
    alias_type: z.enum(aliasTypeValues),
    evidence_text: z.string().min(1, 'evidence_text required for alias'),
    citation_label: z.string().min(1),
    verification_status: z.enum(['supported', 'needs_review']),
  })).optional().default([]),

  proposed_tags: z.array(z.object({
    tag: z.string().min(1),
    category: z.string().optional(),
    evidence_text: z.string().min(1, 'evidence_text required for tag'),
    citation_label: z.string().min(1),
    verification_status: z.enum(['supported', 'needs_review']),
  })).optional().default([]),

  proposed_sections: z.array(z.object({
    section_title: z.string().min(1),
    parent_section_title: z.string().nullable().optional(),
    order_index: z.number(),
  })).optional().default([]),

  facts: z.array(z.object({
    proposed_section_title: z.string().min(1, 'proposed_section_title required'),
    proposed_parent_section_title: z.string().nullable().optional(),
    proposed_bullet: z.string().min(1, 'proposed_bullet required'),
    block_type: z.enum(blockTypeValues).optional().default('bullet'),
    label_type: z.enum(labelTypeValues).nullable().optional(),
    evidence_text: z.string().min(1, 'evidence_text is required — no hallucinations'),
    citation_label: z.string().min(1, 'citation_label required'),
    page_start: z.number().nullable().optional(),
    page_end: z.number().nullable().optional(),
    verification_status: z.enum(verificationValues),
    reason_for_status: z.string().optional().default(''),
    possible_duplicate_of: z.string().nullable().optional(),
    possible_conflict_with: z.string().nullable().optional(),
    notes: z.string().optional().default(''),
  })).min(1, 'At least one fact is required'),

  suggested_images: z.array(z.object({
    section_title: z.string().min(1),
    suggested_image_text: z.string().min(1),
    caption: z.string(),
    citation_label: z.string().min(1),
    evidence_text: z.string().min(1),
    verification_status: z.enum(['supported', 'needs_review']),
  })).optional().default([]),

  review_flags: z.array(z.object({
    type: z.enum(reviewFlagTypeValues),
    description: z.string().min(1),
    evidence_text: z.string().optional().default(''),
    citation_label: z.string().optional().default(''),
  })).optional().default([]),
})

export type IngestionImportV2 = z.infer<typeof ingestionSchemaV2>

export function validateIngestionV2(raw: unknown): { success: true; data: IngestionImportV2 } | { success: false; errors: string[] } {
  const result = ingestionSchemaV2.safeParse(raw)
  if (result.success) return { success: true, data: result.data }
  const errors = result.error.issues.map(e => `${e.path.map(String).join('.')}: ${e.message}`)
  return { success: false, errors }
}
