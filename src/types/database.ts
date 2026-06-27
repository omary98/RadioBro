export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type ArticleStatus = 'draft' | 'review' | 'published' | 'archived'
export type AliasType = 'synonym' | 'abbreviation' | 'search_phrase' | 'clinical_presentation'
export type BlockType = 'bullet' | 'paragraph' | 'table' | 'callout' | 'checklist' | 'heading'
export type LabelType = 'high_yield' | 'pitfall' | 'emergency' | 'classic_sign' | 'differential' | 'reporting' | 'protocol' | 'management' | 'pediatric' | 'adult' | 'anatomy' | 'procedure' | 'complication' | 'mimic'
export type VerificationStatus = 'supported' | 'needs_review' | 'unsupported' | 'conflict' | 'duplicate_candidate'
export type DraftFactStatus = 'supported' | 'approved' | 'needs_review' | 'unsupported' | 'conflict' | 'duplicate_candidate' | 'rejected'
export type ConflictType = 'duplicate' | 'conflict' | 'unclear' | 'support_gap'
export type ConflictStatus = 'unresolved' | 'merged' | 'kept_separate' | 'rejected'
export type RelationshipType = 'related' | 'differential' | 'complication' | 'protocol' | 'anatomy' | 'sign' | 'staging' | 'procedure'
export type IngestionJobStatus = 'pending' | 'processing' | 'review' | 'completed' | 'abandoned'
export type Confidence = 'high' | 'medium' | 'low'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  role: string
  avatar_url: string | null
  created_at: string
  updated_at: string
}

export interface SourceBook {
  id: string
  user_id: string
  title: string
  authors: string | null
  edition: string | null
  year: number | null
  publisher: string | null
  isbn: string | null
  abbreviation: string | null
  color: string
  notes: string | null
  created_at: string
  updated_at: string
}

export interface SourceDocument {
  id: string
  user_id: string
  source_book_id: string | null
  file_name: string | null
  original_file_name: string | null
  storage_path: string | null
  mime_type: string | null
  file_size: number | null
  document_type: string
  notes: string | null
  created_at: string
  updated_at: string
  source_books?: SourceBook
}

export interface SourceChunk {
  id: string
  user_id: string
  source_book_id: string | null
  source_document_id: string | null
  chapter: string | null
  section_title: string | null
  subsection_title: string | null
  page_start: number | null
  page_end: number | null
  location_label: string | null
  raw_text: string
  created_at: string
  updated_at: string
  source_books?: SourceBook
}

export interface TemplateSectionDef {
  key: string
  title: string
  order: number
  parent_key?: string
}

export interface ArticleType {
  id: string
  user_id: string
  name: string
  slug: string
  description: string | null
  icon: string
  color: string
  template_sections: TemplateSectionDef[]
  created_at: string
  updated_at: string
}

export interface Tag {
  id: string
  user_id: string
  name: string
  category: string | null
  color: string | null
  created_at: string
}

export interface Article {
  id: string
  user_id: string
  title: string
  slug: string
  article_type_id: string | null
  article_type_slug: string | null
  status: ArticleStatus
  summary: string | null
  system: string | null
  region: string | null
  pediatric_relevance: boolean
  adult_relevance: boolean
  emergency_relevance: boolean
  created_at: string
  updated_at: string
  article_types?: ArticleType
  article_aliases?: ArticleAlias[]
  article_tags?: { tags: Tag }[]
}

export interface ArticleAlias {
  id: string
  user_id: string
  article_id: string
  alias: string
  alias_type: AliasType
  created_at: string
}

export interface ArticleSection {
  id: string
  user_id: string
  article_id: string
  parent_section_id: string | null
  template_section_key: string | null
  title: string
  order_index: number
  is_visible: boolean
  is_collapsed: boolean
  created_at: string
  updated_at: string
  article_blocks?: ArticleBlock[]
  children?: ArticleSection[]
}

export interface ArticleBlock {
  id: string
  user_id: string
  section_id: string
  block_type: BlockType
  content: string
  table_data: Json | null
  order_index: number
  label_type: LabelType | null
  verification_status: VerificationStatus
  created_at: string
  updated_at: string
  block_citations?: BlockCitation[]
}

export interface BlockCitation {
  id: string
  user_id: string
  block_id: string
  source_book_id: string | null
  source_chunk_id: string | null
  page_start: number | null
  page_end: number | null
  chapter: string | null
  section_title: string | null
  citation_label: string
  evidence_text: string | null
  evidence_visibility: 'hidden' | 'visible'
  confidence: Confidence
  created_at: string
  updated_at: string
  source_books?: SourceBook
}

export interface ArticleImage {
  id: string
  user_id: string
  article_id: string
  section_id: string | null
  storage_path: string
  file_name: string | null
  file_size: number | null
  mime_type: string | null
  caption: string | null
  modality: string | null
  view_or_sequence: string | null
  source_book_id: string | null
  source_chunk_id: string | null
  citation_label: string | null
  notes: string | null
  order_index: number
  created_at: string
  updated_at: string
}

export interface ArticleLink {
  id: string
  user_id: string
  source_article_id: string
  target_article_id: string
  relationship_type: RelationshipType
  created_at: string
  target_article?: Article
  source_article?: Article
}

export interface IngestionJob {
  id: string
  user_id: string
  title: string
  status: IngestionJobStatus
  source_book_id: string | null
  source_chunk_ids: string[] | null
  target_article_id: string | null
  article_type_slug: string | null
  raw_prompt: string | null
  raw_output: string | null
  notes: string | null
  created_at: string
  updated_at: string
  source_books?: SourceBook
  articles?: Article
}

export interface DraftFact {
  id: string
  user_id: string
  ingestion_job_id: string | null
  proposed_article_id: string | null
  proposed_section_title: string | null
  proposed_block_content: string
  block_type: string
  evidence_text: string | null
  source_chunk_id: string | null
  citation_label: string | null
  page_start: number | null
  page_end: number | null
  label_type: string | null
  verification_status: DraftFactStatus
  review_note: string | null
  possible_duplicate_of: string | null
  possible_conflict_with: string | null
  published_block_id: string | null
  created_at: string
  updated_at: string
}

export type OcrLabRunStatus = 'draft' | 'imported' | 'reviewed' | 'published' | 'failed'
export type OcrLabRunMode = 'copy_paste' | 'automatic'
export type OcrLabProposalStatus = 'pending' | 'accepted' | 'rejected' | 'created' | 'linked'

export interface OcrLabRun {
  id: string
  user_id: string
  source_book_id: string | null
  source_document_id: string | null
  source_chunk_id: string | null
  run_title: string
  chapter: string | null
  section_title: string | null
  subsection_title: string | null
  page_start: number | null
  page_end: number | null
  citation_label: string | null
  raw_ocr_text: string | null
  cleaned_ocr_text: string | null
  generated_prompt: string | null
  ai_output_json: unknown | null
  mode: OcrLabRunMode
  status: OcrLabRunStatus
  error_message: string | null
  created_at: string
  updated_at: string
  source_books?: SourceBook
}

export interface OcrLabArticleProposal {
  id: string
  run_id: string
  user_id: string
  article_temp_id: string | null
  target_article_id: string | null
  ingestion_job_id: string | null
  proposed_title: string
  proposed_article_type: string | null
  proposed_summary: string | null
  proposed_system: string | null
  proposed_region: string | null
  pediatric_relevance: boolean
  adult_relevance: boolean
  emergency_relevance: boolean
  verification_status: string
  evidence_text: string | null
  status: OcrLabProposalStatus
  created_at: string
  articles?: Article
  ingestion_jobs?: IngestionJob
}

export interface MergeConflict {
  id: string
  user_id: string
  article_id: string | null
  block_a_id: string | null
  block_b_id: string | null
  draft_fact_a_id: string | null
  draft_fact_b_id: string | null
  conflict_type: ConflictType
  description: string | null
  status: ConflictStatus
  resolution_note: string | null
  created_at: string
  updated_at: string
}

export interface DashboardStats {
  total_articles: number
  draft_articles: number
  review_articles: number
  published_articles: number
  source_books: number
  source_chunks: number
  unsupported_blocks: number
  needs_review_blocks: number
  unresolved_conflicts: number
  duplicate_candidates: number
  pending_draft_facts: number
}

// Ingestion JSON schema type
export interface IngestionImport {
  article_title: string
  article_type: string
  source: {
    book_abbreviation?: string
    book_title?: string
    edition?: string
    year?: number
  }
  source_chunk_metadata: {
    chapter?: string
    section_title?: string
    subsection_title?: string
    page_start?: number
    page_end?: number
    location_label?: string
  }
  proposed_aliases?: Array<{
    alias: string
    alias_type: AliasType
  }>
  proposed_tags?: string[]
  proposed_sections?: string[]
  facts: Array<{
    proposed_section_title: string
    proposed_bullet: string
    evidence_text: string
    citation_label: string
    page_start?: number
    page_end?: number
    verification_status: DraftFactStatus
    label_type?: LabelType
    notes?: string
    possible_duplicate_of?: string | null
    possible_conflict_with?: string | null
  }>
  suggested_images?: Array<{
    section_title: string
    suggested_image_text: string
    caption: string
    citation_label: string
  }>
}
