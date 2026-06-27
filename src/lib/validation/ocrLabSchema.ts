import { z } from 'zod'

const aliasTypeValues = ['synonym', 'abbreviation', 'search_phrase', 'clinical_presentation'] as const
const verificationValues = ['supported', 'needs_review', 'unsupported', 'conflict', 'duplicate_candidate'] as const
const blockTypeValues = ['bullet', 'table', 'callout', 'checklist'] as const
const labelTypeValues = ['high_yield', 'pitfall', 'emergency', 'classic_sign', 'differential', 'reporting', 'protocol', 'management', 'pediatric', 'adult', 'anatomy', 'procedure', 'complication', 'mimic'] as const
const tagCategoryValues = ['system', 'region', 'modality', 'pathology', 'emergency', 'pediatric', 'adult', 'imaging_sign', 'differential', 'protocol', 'procedure', 'anatomy', 'oncology', 'trauma', 'infection', 'congenital', 'vascular', 'other'] as const
const reviewFlagTypeValues = ['ocr_unclear', 'unsupported', 'possible_conflict', 'possible_duplicate', 'inference_needed', 'missing_context', 'multiple_topics', 'source_metadata_missing'] as const

const OcrAliasSchema = z.object({
  alias: z.string().min(1),
  alias_type: z.enum(aliasTypeValues),
  evidence_text: z.string().min(1, 'evidence_text required for alias'),
  citation_label: z.string().min(1),
  verification_status: z.enum(['supported', 'needs_review']),
})

const OcrTagSchema = z.object({
  tag: z.string().min(1),
  category: z.enum(tagCategoryValues).optional(),
  evidence_text: z.string().min(1, 'evidence_text required for tag'),
  citation_label: z.string(),
  verification_status: z.enum(['supported', 'needs_review']),
})

const OcrSectionSchema = z.object({
  section_temp_id: z.string(),
  section_title: z.string().min(1),
  parent_section_title: z.string().nullable().optional(),
  order_index: z.number().int(),
  reason: z.string().optional().default(''),
})

const OcrFactSchema = z.object({
  fact_temp_id: z.string(),
  proposed_section_title: z.string().min(1, 'proposed_section_title required'),
  proposed_parent_section_title: z.string().nullable().optional(),
  proposed_bullet: z.string().min(1, 'proposed_bullet required'),
  block_type: z.enum(blockTypeValues).optional().default('bullet'),
  label_type: z.enum(labelTypeValues).nullable().optional(),
  evidence_text: z.string().min(1, 'evidence_text is required — no hallucinations'),
  citation_label: z.string().min(1),
  page_start: z.number().nullable().optional(),
  page_end: z.number().nullable().optional(),
  verification_status: z.enum(verificationValues),
  reason_for_status: z.string().optional().default(''),
  possible_duplicate_of: z.string().nullable().optional(),
  possible_conflict_with: z.string().nullable().optional(),
  notes: z.string().optional().default(''),
})

const OcrImageSchema = z.object({
  section_title: z.string().min(1),
  suggested_image_text: z.string().min(1),
  caption: z.string(),
  citation_label: z.string(),
  evidence_text: z.string(),
  verification_status: z.enum(['supported', 'needs_review']),
})

const OcrArticleProposalSchema = z.object({
  article_temp_id: z.string(),
  article_title: z.string().min(1, 'article_title required'),
  article_type: z.string().min(1, 'article_type required'),
  reason_for_article_type: z.string().optional().default(''),
  system: z.string().optional().default(''),
  region: z.string().optional().default(''),
  pediatric_relevance: z.boolean().optional().default(false),
  adult_relevance: z.boolean().optional().default(true),
  emergency_relevance: z.boolean().optional().default(false),
  summary: z.string().optional().default(''),
  verification_status: z.enum(['supported', 'needs_review']).optional().default('needs_review'),
  evidence_text: z.string().optional().default(''),
  proposed_aliases: z.array(OcrAliasSchema).optional().default([]),
  proposed_tags: z.array(OcrTagSchema).optional().default([]),
  proposed_sections: z.array(OcrSectionSchema).optional().default([]),
  facts: z.array(OcrFactSchema).min(1, 'At least one fact required per proposed article'),
  suggested_images: z.array(OcrImageSchema).optional().default([]),
})

const OcrReviewFlagSchema = z.object({
  type: z.enum(reviewFlagTypeValues),
  description: z.string().min(1),
  evidence_text: z.string().optional().default(''),
  citation_label: z.string().optional().default(''),
})

export const ocrLabSchema = z.object({
  run_title: z.string().min(1, 'run_title required'),
  source: z.object({
    source_book_title: z.string().optional().default(''),
    source_book_abbreviation: z.string().optional().default(''),
    source_document_name: z.string().optional().default(''),
    chapter: z.string().optional().default(''),
    section_title: z.string().optional().default(''),
    subsection_title: z.string().optional().default(''),
    page_start: z.number().nullable().optional(),
    page_end: z.number().nullable().optional(),
    citation_label: z.string().min(1, 'citation_label in source required'),
  }),
  ocr_quality: z.object({
    quality: z.enum(['good', 'moderate', 'poor']).optional().default('good'),
    issues: z.array(z.string()).optional().default([]),
    cleaning_notes: z.string().optional().default(''),
  }).optional(),
  proposed_articles: z.array(OcrArticleProposalSchema).min(1, 'At least one proposed_article required'),
  global_review_flags: z.array(OcrReviewFlagSchema).optional().default([]),
})

export type OcrLabOutput = z.infer<typeof ocrLabSchema>
export type OcrArticleProposal = z.infer<typeof OcrArticleProposalSchema>
export type OcrFact = z.infer<typeof OcrFactSchema>

export function validateOcrLabOutput(raw: unknown): { success: true; data: OcrLabOutput } | { success: false; errors: string[] } {
  const result = ocrLabSchema.safeParse(raw)
  if (result.success) return { success: true, data: result.data }
  const errors = result.error.issues.map(e => `${e.path.map(String).join('.')}: ${e.message}`)
  return { success: false, errors }
}

export function parseOcrLabJson(text: string): { success: true; data: OcrLabOutput } | { success: false; errors: string[] } {
  let raw: unknown
  try {
    // Strip markdown code fences if AI wrapped the JSON
    const stripped = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    raw = JSON.parse(stripped)
  } catch {
    return { success: false, errors: ['Invalid JSON — could not parse. Check for missing commas, unclosed brackets, or markdown fences.'] }
  }
  return validateOcrLabOutput(raw)
}
