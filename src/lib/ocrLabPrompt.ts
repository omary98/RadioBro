export interface OcrLabPromptContext {
  sourceBook: {
    title: string
    abbreviation?: string | null
    authors?: string | null
    edition?: string | null
    year?: number | null
  } | null
  sourceDocumentName?: string | null
  chapter?: string
  sectionTitle?: string
  subsectionTitle?: string
  pageStart?: number | null
  pageEnd?: number | null
  citationLabel: string
  cleanedOcrText: string
  targetMode: 'existing' | 'new' | 'ai_suggest'
  targetArticleTitle?: string
  targetArticleType?: string
  includeImageSuggestions: boolean
  detectDuplicates: boolean
  detectConflicts: boolean
}

export function buildOcrLabPrompt(ctx: OcrLabPromptContext): string {
  const bookRef = ctx.sourceBook
    ? [
        ctx.sourceBook.title,
        ctx.sourceBook.abbreviation ? `[${ctx.sourceBook.abbreviation}]` : null,
        ctx.sourceBook.authors,
        ctx.sourceBook.edition ? `${ctx.sourceBook.edition} ed.` : null,
        ctx.sourceBook.year ? String(ctx.sourceBook.year) : null,
      ].filter(Boolean).join(' · ')
    : 'Unknown source'

  const locationParts = [
    ctx.chapter,
    ctx.sectionTitle,
    ctx.subsectionTitle,
    ctx.pageStart != null
      ? ctx.pageEnd != null && ctx.pageEnd !== ctx.pageStart
        ? `pp. ${ctx.pageStart}–${ctx.pageEnd}`
        : `p. ${ctx.pageStart}`
      : null,
  ].filter(Boolean)

  const targetHint =
    ctx.targetMode === 'existing' && ctx.targetArticleTitle
      ? `Target article: "${ctx.targetArticleTitle}" (add facts to this existing article). Article type: ${ctx.targetArticleType || 'unknown'}.`
      : ctx.targetMode === 'new' && ctx.targetArticleTitle
      ? `Create a new article titled "${ctx.targetArticleTitle}". Article type hint: ${ctx.targetArticleType || 'let AI determine'}.`
      : 'Determine the article title(s) and type(s) from the source text.'

  const duplicateNote = ctx.detectDuplicates
    ? 'Flag any fact that looks like it may duplicate a commonly known fact in this specialty — mark verification_status as "duplicate_candidate" and explain in reason_for_status.'
    : ''
  const conflictNote = ctx.detectConflicts
    ? 'Flag any fact that appears to contradict another fact in the same output — mark verification_status as "conflict" and explain in reason_for_status.'
    : ''
  const imageNote = ctx.includeImageSuggestions
    ? 'Include suggested_images entries for imaging findings that would benefit from a figure.'
    : 'Leave suggested_images as an empty array.'

  return `You are a radiology knowledge extraction assistant with strict evidence requirements.

SOURCE REFERENCE
================
Book: ${bookRef}
${ctx.sourceDocumentName ? `Document: ${ctx.sourceDocumentName}` : ''}
Location: ${locationParts.join(' › ') || 'Not specified'}
Citation label: ${ctx.citationLabel}

TARGET
======
${targetHint}

STRICT RULES — READ ALL BEFORE PROCEEDING
==========================================
NO HALLUCINATION
1. Use ONLY information present in the OCR text below. Do not add outside radiology knowledge.
2. Every fact ("proposed_bullet") must have evidence_text — verbatim or near-verbatim copy from the source.
3. If a fact cannot be supported by a direct quote or close paraphrase from the source, set verification_status to "unsupported".
4. Do not infer, extrapolate, or fill gaps. If the source is silent, you are silent.
5. If OCR is unclear or garbled, mark that fact with verification_status "needs_review" and add a review_flag of type "ocr_unclear".
6. If the source is insufficient to determine a fact with confidence, flag "missing_context".

CITATIONS
7. Every fact must have citation_label: "${ctx.citationLabel}"
8. Every alias must have evidence_text and citation_label.
9. Every tag must have evidence_text or be marked needs_review if inferred from obvious context.

MULTI-ARTICLE DETECTION
10. If the source text clearly covers more than one distinct article topic (e.g., two separate diseases), split into multiple entries in proposed_articles.
11. If you are uncertain whether content belongs to one article or two, add a global_review_flag of type "multiple_topics" describing the ambiguity.
12. Do not force all content into one article if the source obviously covers separate entities.

SECTION PLACEMENT
13. Map each fact to the most appropriate radiology article section: Epidemiology, Aetiology, Pathophysiology, Imaging Features (with modality subsections), Differential Diagnosis, Complications, Management, Reporting Template, Classification / Staging, Procedure, Normal Findings, Variants, Pearls / Pitfalls, etc.
14. Do not create empty sections.
15. Subsections should have parent_section_title set to their parent name.

FACT FORMAT
16. Write bullets in compressed clinical note style: concise, precise, no filler words.
17. Closely related facts may be combined into one bullet if they are inseparable in meaning.
18. Do not fragment facts unnecessarily.
19. Preserve imaging modality specificity (CT, MRI, US, X-ray, etc.) — do not conflate findings across modalities.
20. Preserve quantitative values exactly as stated in the source (measurements, thresholds, percentages).

CONTENT PRESERVATION
21. Preserve classification and staging systems exactly as in the source.
22. Preserve differentials as a list within a Differential Diagnosis section.
23. Preserve protocol details in a Technique/Protocol section.
24. Preserve pediatric/adult distinctions with appropriate label_type ("pediatric" or "adult").
25. Preserve complications in a Complications section.

${duplicateNote}
${conflictNote}
${imageNote}

ARTICLE TYPE VALUES (use exactly one of these)
===============================================
Disease / Entity | Anatomy | Physiology / Pathophysiology | Imaging Sign | Differential Diagnosis | Imaging Protocol | Procedure / Interventional Radiology | Classification / Staging System | Normal Variant | Reporting Checklist | Modality Technique | Complication | Syndrome | Emergency / On-call Topic

VERIFICATION STATUS VALUES
==========================
supported | needs_review | unsupported | conflict | duplicate_candidate

LABEL TYPE VALUES (optional per fact)
======================================
high_yield | pitfall | emergency | classic_sign | differential | reporting | protocol | management | pediatric | adult | anatomy | procedure | complication | mimic

OUTPUT FORMAT
=============
Return ONLY valid JSON. No markdown, no code fences, no commentary before or after. The JSON must match this exact schema:

{
  "run_title": "<concise title for this extraction run>",
  "source": {
    "source_book_title": "${ctx.sourceBook?.title || ''}",
    "source_book_abbreviation": "${ctx.sourceBook?.abbreviation || ''}",
    "source_document_name": "${ctx.sourceDocumentName || ''}",
    "chapter": "${ctx.chapter || ''}",
    "section_title": "${ctx.sectionTitle || ''}",
    "subsection_title": "${ctx.subsectionTitle || ''}",
    "page_start": ${ctx.pageStart ?? 'null'},
    "page_end": ${ctx.pageEnd ?? 'null'},
    "citation_label": "${ctx.citationLabel}"
  },
  "ocr_quality": {
    "quality": "good | moderate | poor",
    "issues": ["list of specific OCR quality issues found"],
    "cleaning_notes": "brief note on what was unclear"
  },
  "proposed_articles": [
    {
      "article_temp_id": "A1",
      "article_title": "",
      "article_type": "",
      "reason_for_article_type": "",
      "system": "",
      "region": "",
      "pediatric_relevance": false,
      "adult_relevance": true,
      "emergency_relevance": false,
      "summary": "",
      "verification_status": "supported | needs_review",
      "evidence_text": "",
      "proposed_aliases": [
        {
          "alias": "",
          "alias_type": "synonym | abbreviation | search_phrase | clinical_presentation",
          "evidence_text": "",
          "citation_label": "${ctx.citationLabel}",
          "verification_status": "supported | needs_review"
        }
      ],
      "proposed_tags": [
        {
          "tag": "",
          "category": "system | region | modality | pathology | emergency | pediatric | adult | imaging_sign | differential | protocol | procedure | anatomy | oncology | trauma | infection | congenital | vascular | other",
          "evidence_text": "",
          "citation_label": "${ctx.citationLabel}",
          "verification_status": "supported | needs_review"
        }
      ],
      "proposed_sections": [
        {
          "section_temp_id": "S1",
          "section_title": "",
          "parent_section_title": null,
          "order_index": 0,
          "reason": ""
        }
      ],
      "facts": [
        {
          "fact_temp_id": "F1",
          "proposed_section_title": "",
          "proposed_parent_section_title": null,
          "proposed_bullet": "",
          "block_type": "bullet | table | callout | checklist",
          "label_type": null,
          "evidence_text": "",
          "citation_label": "${ctx.citationLabel}",
          "page_start": null,
          "page_end": null,
          "verification_status": "supported | needs_review | unsupported | conflict | duplicate_candidate",
          "reason_for_status": "",
          "possible_duplicate_of": null,
          "possible_conflict_with": null,
          "notes": ""
        }
      ],
      "suggested_images": [
        {
          "section_title": "",
          "suggested_image_text": "",
          "caption": "",
          "citation_label": "${ctx.citationLabel}",
          "evidence_text": "",
          "verification_status": "supported | needs_review"
        }
      ]
    }
  ],
  "global_review_flags": [
    {
      "type": "ocr_unclear | unsupported | possible_conflict | possible_duplicate | inference_needed | missing_context | multiple_topics | source_metadata_missing",
      "description": "",
      "evidence_text": "",
      "citation_label": "${ctx.citationLabel}"
    }
  ]
}

SOURCE TEXT TO PROCESS
======================
${ctx.cleanedOcrText}

--- END OF SOURCE TEXT ---

Now return only the JSON. No preamble. No markdown.`
}

export function buildCitationLabel(
  book: { title: string; abbreviation?: string | null } | null,
  chapter: string,
  pageStart: string | number | null | undefined,
  pageEnd: string | number | null | undefined
): string {
  const bookPart = book?.abbreviation || book?.title || 'Source'
  const parts: string[] = [bookPart]
  if (chapter) parts.push(chapter)
  const ps = pageStart != null && String(pageStart) !== '' ? Number(pageStart) : null
  const pe = pageEnd != null && String(pageEnd) !== '' ? Number(pageEnd) : null
  if (ps != null) {
    parts.push(ps === pe || pe == null ? `p. ${ps}` : `pp. ${ps}–${pe}`)
  }
  return parts.join(', ')
}

export function cleanOcrText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim()
}
