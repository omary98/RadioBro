import type { SourceBook, SourceChunk, ArticleType, ArticleSection, ArticleAlias, Tag } from '@/types/database'

interface PromptOptions {
  includeExistingContent: boolean
  includeDuplicateDetection: boolean
  includeConflictDetection: boolean
  includeImageSuggestions: boolean
  strictJsonOnly: boolean
}

interface PromptContext {
  sourceBook: SourceBook | null
  chunk: SourceChunk | null
  customText: string
  chapter: string
  sectionTitle: string
  pageStart: string
  pageEnd: string
  articleTitle: string
  articleType: ArticleType | null
  existingSections: ArticleSection[]
  existingAliases: ArticleAlias[]
  existingTags: Tag[]
  options: PromptOptions
}

function buildCitationLabel(book: SourceBook | null, pageStart: string, pageEnd: string, chunk: SourceChunk | null): string {
  const abbrev = book?.abbreviation || book?.title?.split(' ')[0] || 'Ref'
  const ps = pageStart || chunk?.page_start?.toString() || ''
  const pe = pageEnd || chunk?.page_end?.toString() || ''
  if (ps && pe && ps !== pe) return `${abbrev} p.${ps}–${pe}`
  if (ps) return `${abbrev} p.${ps}`
  return abbrev
}

function buildExistingContentSummary(sections: ArticleSection[]): string {
  if (!sections.length) return 'No existing content.'
  const lines: string[] = []
  const topLevel = sections.filter(s => !s.parent_section_id).sort((a, b) => a.order_index - b.order_index)
  for (const s of topLevel) {
    const blocks = (s.article_blocks || []).sort((a, b) => a.order_index - b.order_index)
    if (blocks.length) {
      lines.push(`[${s.title}]`)
      blocks.slice(0, 6).forEach(b => lines.push(`  - ${b.content}`))
      if (blocks.length > 6) lines.push(`  ... (${blocks.length - 6} more)`)
    }
  }
  return lines.join('\n') || 'Sections exist but no blocks yet.'
}

export function buildIngestionPromptV2(ctx: PromptContext): string {
  const {
    sourceBook, chunk, customText, chapter, sectionTitle, pageStart, pageEnd,
    articleTitle, articleType, existingSections, existingAliases, existingTags, options,
  } = ctx

  const sourceText = customText || chunk?.raw_text || ''
  const citLabel = buildCitationLabel(sourceBook, pageStart, pageEnd, chunk)
  const effectiveChapter = chapter || chunk?.chapter || ''
  const effectiveSection = sectionTitle || chunk?.section_title || ''
  const effectivePageStart = pageStart || chunk?.page_start?.toString() || ''
  const effectivePageEnd = pageEnd || chunk?.page_end?.toString() || ''
  const templateSections = articleType?.template_sections || []
  const topLevelSections = templateSections.filter(s => !s.parent_key).sort((a, b) => a.order - b.order)
  const subSections = templateSections.filter(s => s.parent_key)

  const templateDescription = topLevelSections.map(s => {
    const children = subSections.filter(c => c.parent_key === s.key)
    if (children.length) {
      return `  "${s.title}" → subsections: ${children.map(c => `"${c.title}"`).join(', ')}`
    }
    return `  "${s.title}"`
  }).join('\n')

  const existingContent = options.includeExistingContent
    ? buildExistingContentSummary(existingSections)
    : null

  const aliasesStr = existingAliases.length
    ? existingAliases.map(a => `${a.alias} (${a.alias_type})`).join(', ')
    : 'none'

  const tagsStr = existingTags.length
    ? existingTags.map(t => t.name).join(', ')
    : 'none'

  const outputSchemaStr = `{
  "article_title": "${articleTitle || 'FILL IN'}",
  "article_type": "${articleType?.slug || 'disease-entity'}",
  "source": {
    "source_book_title": "${sourceBook?.title || ''}",
    "chapter": "${effectiveChapter}",
    "section_title": "${effectiveSection}",
    "page_start": ${effectivePageStart || 'null'},
    "page_end": ${effectivePageEnd || 'null'},
    "citation_label": "${citLabel}"
  },
  "proposed_aliases": [
    {
      "alias": "SYNONYM OR ABBREVIATION FOUND IN TEXT",
      "alias_type": "synonym | abbreviation | search_phrase | clinical_presentation",
      "evidence_text": "EXACT SENTENCE showing this alias",
      "citation_label": "${citLabel}",
      "verification_status": "supported | needs_review"
    }
  ],
  "proposed_tags": [
    {
      "tag": "TAG NAME",
      "category": "System | Modality | Emergency | Procedure | Anatomy | Pathology | Sign | Other",
      "evidence_text": "EXACT SENTENCE supporting this tag",
      "citation_label": "${citLabel}",
      "verification_status": "supported | needs_review"
    }
  ],
  "proposed_sections": [
    {
      "section_title": "SECTION TITLE MATCHING TEMPLATE",
      "parent_section_title": null,
      "order_index": 0
    }
  ],
  "facts": [
    {
      "proposed_section_title": "SECTION TITLE",
      "proposed_parent_section_title": null,
      "proposed_bullet": "Concise compressed note-style bullet",
      "block_type": "bullet | table | callout | checklist",
      "label_type": null,
      "evidence_text": "EXACT OR NEAR-EXACT SENTENCE FROM SOURCE TEXT",
      "citation_label": "${citLabel}",
      "page_start": ${effectivePageStart || 'null'},
      "page_end": ${effectivePageEnd || 'null'},
      "verification_status": "supported | needs_review | unsupported | conflict | duplicate_candidate",
      "reason_for_status": "Explain if not 'supported'",
      "possible_duplicate_of": null,
      "possible_conflict_with": null,
      "notes": ""
    }
  ],${options.includeImageSuggestions ? `
  "suggested_images": [
    {
      "section_title": "SECTION TITLE",
      "suggested_image_text": "Description of figure/image mentioned in source",
      "caption": "Caption text from source",
      "citation_label": "${citLabel}",
      "evidence_text": "SENTENCE mentioning this image",
      "verification_status": "supported | needs_review"
    }
  ],` : ''}
  "review_flags": [
    {
      "type": "ocr_unclear | unsupported | possible_conflict | possible_duplicate | inference_needed | missing_context",
      "description": "Explain what needs review",
      "evidence_text": "Relevant source text",
      "citation_label": "${citLabel}"
    }
  ]
}`

  const lines: string[] = []

  if (options.strictJsonOnly) {
    lines.push('Output ONLY a valid JSON object. No prose, no markdown, no explanation. Start with { and end with }.')
    lines.push('')
  }

  lines.push('You are a radiology knowledge extraction assistant. Your task is to convert the provided source text into structured radiology reference content.')
  lines.push('')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('STRICT RULES — READ ALL BEFORE PROCEEDING')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('')
  lines.push('NO HALLUCINATION RULES:')
  lines.push('1. Use ONLY information explicitly stated in the provided source text.')
  lines.push('2. Do NOT add outside knowledge, even if medically correct.')
  lines.push('3. Do NOT infer unless clearly implied — if inferred, set verification_status to "needs_review" and explain in reason_for_status.')
  lines.push('4. Every proposed_bullet must be directly supported by evidence_text from the source.')
  lines.push('5. evidence_text must be the exact or near-exact sentence(s) from the source text.')
  lines.push('6. If a sentence has an apparent OCR error, copy it as-is and flag as "ocr_unclear" in review_flags.')
  lines.push('7. Do NOT include "common knowledge" not present in the source text.')
  lines.push('')
  lines.push('CITATION RULES:')
  lines.push('8. Every fact must include citation_label.')
  lines.push('9. citation_label format: [Book abbreviation] p.[page] — e.g. "' + citLabel + '"')
  lines.push('10. If page numbers are not provided, use the book abbreviation only.')
  lines.push('')
  lines.push('FORMATTING RULES:')
  lines.push('11. Bullets must be concise compressed note-style — remove filler words, keep medical facts.')
  lines.push('12. Rephrase only to improve clarity and brevity. Never alter medical meaning.')
  lines.push('13. Strongly related facts from the same sentence/paragraph may be combined into one bullet.')
  lines.push('14. The order of bullets may be changed to match the article template sections.')
  lines.push('15. Use tables (block_type: "table") only when clearly better than bullets — e.g. staging systems, comparison tables.')
  lines.push('16. Use callout (block_type: "callout") for warnings, emergencies, or critical facts.')
  lines.push('')
  lines.push('SECTION RULES:')
  lines.push('17. Assign each fact to the most appropriate section from the template below.')
  lines.push('18. Do NOT force sections not supported by the source text.')
  lines.push('19. Do NOT create empty sections.')
  lines.push('20. Include parent_section_title for subsections (e.g. CT, MRI are subsections of Imaging).')
  lines.push('')
  lines.push('LABEL RULES (label_type field):')
  lines.push('21. Mark emergency/urgent facts: "emergency"')
  lines.push('22. Mark important exam/clinical facts: "high_yield"')
  lines.push('23. Mark common errors/traps: "pitfall"')
  lines.push('24. Mark classic radiology signs: "classic_sign"')
  lines.push('25. Mark differential diagnosis items: "differential"')
  lines.push('26. Mark reporting-relevant facts: "reporting"')
  lines.push('27. Mark pediatric-specific facts: "pediatric"')
  lines.push('28. Mark adult-specific facts: "adult"')
  lines.push('29. Mark complication-related facts: "complication"')
  lines.push('30. Mark mimics/pitfalls: "mimic"')
  lines.push('31. Leave null if no label applies.')
  lines.push('')

  if (options.includeDuplicateDetection || options.includeConflictDetection) {
    lines.push('DUPLICATION AND CONFLICT RULES:')
    if (options.includeDuplicateDetection) {
      lines.push('32. If a fact appears to duplicate an existing article bullet (see existing content below), set verification_status to "duplicate_candidate" and set possible_duplicate_of to the similar existing bullet text.')
    }
    if (options.includeConflictDetection) {
      lines.push('33. If a fact contradicts an existing article bullet on the same subject, set verification_status to "conflict" and set possible_conflict_with to the conflicting existing bullet text.')
    }
    lines.push('')
  }

  lines.push('PRESERVATION RULES:')
  lines.push('34. Preserve staging/classification systems exactly as given in the source.')
  lines.push('35. Preserve modality-specific imaging findings under the correct modality subsection.')
  lines.push('36. Preserve pediatric vs adult distinctions.')
  lines.push('37. Preserve emergency/urgent implications.')
  lines.push('38. Preserve pitfalls, mimics, and differential diagnoses.')
  lines.push('')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('SOURCE INFORMATION')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('')
  lines.push(`Book: ${sourceBook?.title || 'Unknown'}${sourceBook?.authors ? ` by ${sourceBook.authors}` : ''}${sourceBook?.edition ? `, ${sourceBook.edition}` : ''}${sourceBook?.year ? ` (${sourceBook.year})` : ''}`)
  lines.push(`Abbreviation: ${sourceBook?.abbreviation || 'Ref'}`)
  if (effectiveChapter) lines.push(`Chapter: ${effectiveChapter}`)
  if (effectiveSection) lines.push(`Section: ${effectiveSection}`)
  if (chunk?.subsection_title) lines.push(`Subsection: ${chunk.subsection_title}`)
  if (effectivePageStart) lines.push(`Pages: ${effectivePageStart}${effectivePageEnd && effectivePageEnd !== effectivePageStart ? `–${effectivePageEnd}` : ''}`)
  lines.push('')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('TARGET ARTICLE')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('')
  lines.push(`Article title: ${articleTitle || 'FILL IN ARTICLE TITLE'}`)
  lines.push(`Article type: ${articleType?.name || 'Disease / Entity'}`)
  lines.push('')
  lines.push('Article template sections (assign facts to these sections):')
  lines.push(templateDescription || '  No template — use your judgment based on article type')
  lines.push('')

  if (options.includeExistingContent && existingContent) {
    lines.push('═══════════════════════════════════════════════════════')
    lines.push('EXISTING ARTICLE CONTENT (for duplicate/conflict detection)')
    lines.push('═══════════════════════════════════════════════════════')
    lines.push('')
    lines.push(existingContent)
    lines.push('')
  }

  if (existingAliases.length || existingTags.length) {
    lines.push('Existing aliases: ' + aliasesStr)
    lines.push('Existing tags: ' + tagsStr)
    lines.push('(Do not re-propose aliases or tags already in use)')
    lines.push('')
  }

  lines.push('═══════════════════════════════════════════════════════')
  lines.push('SOURCE TEXT TO CONVERT')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('')
  lines.push(sourceText)
  lines.push('')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('REQUIRED OUTPUT FORMAT')
  lines.push('═══════════════════════════════════════════════════════')
  lines.push('')
  lines.push('Output ONLY the following JSON object. Fill in all fields based on the source text above.')
  lines.push('Do not include any text before { or after }.')
  lines.push('')
  lines.push(outputSchemaStr)

  return lines.join('\n')
}
