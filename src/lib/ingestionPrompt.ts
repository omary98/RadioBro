import type { SourceBook, SourceChunk, ArticleType } from '@/types/database'

export function buildIngestionPrompt(params: {
  sourceBook: SourceBook | null
  chunk: SourceChunk | null
  customText?: string
  articleTitle?: string
  articleType: ArticleType | null
}): string {
  const { sourceBook, chunk, customText, articleTitle, articleType } = params
  const sourceText = customText || chunk?.raw_text || ''
  const bookAbbrev = sourceBook?.abbreviation || sourceBook?.title || 'Source'
  const pageInfo = chunk?.page_start
    ? `p.${chunk.page_start}${chunk.page_end && chunk.page_end !== chunk.page_start ? `–${chunk.page_end}` : ''}`
    : ''
  const chapterInfo = chunk?.chapter ? `Chapter: ${chunk.chapter}` : ''
  const sectionInfo = chunk?.section_title ? `Section: ${chunk.section_title}` : ''

  const sections = articleType?.template_sections?.map(s => s.title).join(', ') || 'Overview, Key Facts, Imaging, Differential Diagnosis, References'

  return `You are a radiology knowledge assistant converting textbook source text into structured radiology reference bullets. Your output must be a valid JSON object following the exact schema below. You must NOT hallucinate, infer, or add any information not present in the source text. Every fact must be directly traceable to the source text.

## RULES
1. Only extract information explicitly stated in the source text.
2. For every fact, include the EXACT sentence(s) from the source text as evidence_text.
3. Use concise, compressed bullet-note style for proposed_bullet.
4. If a fact is uncertain or inferred (not explicit), set verification_status to "needs_review".
5. If a fact has no direct evidence sentence, set verification_status to "unsupported" — do NOT omit evidence_text; instead write what you found or "No direct sentence found."
6. Flag possible duplicates or conflicts in the fields provided.
7. Do NOT create facts not in the source text.
8. Target sections: ${sections}

## SOURCE INFORMATION
Book: ${sourceBook?.title || 'Unknown'}${sourceBook?.edition ? `, ${sourceBook.edition}` : ''}${sourceBook?.year ? ` (${sourceBook.year})` : ''}
Abbreviation: ${bookAbbrev}
${chapterInfo}
${sectionInfo}
${pageInfo ? `Pages: ${pageInfo}` : ''}

## SOURCE TEXT
${sourceText}

## REQUIRED OUTPUT FORMAT (JSON only — no markdown, no explanation, just the JSON object)

{
  "article_title": "${articleTitle || 'FILL IN ARTICLE TITLE'}",
  "article_type": "${articleType?.slug || 'disease-entity'}",
  "source": {
    "book_abbreviation": "${bookAbbrev}",
    "book_title": "${sourceBook?.title || ''}",
    "edition": "${sourceBook?.edition || ''}",
    "year": ${sourceBook?.year || null}
  },
  "source_chunk_metadata": {
    "chapter": "${chunk?.chapter || ''}",
    "section_title": "${chunk?.section_title || ''}",
    "subsection_title": "${chunk?.subsection_title || ''}",
    "page_start": ${chunk?.page_start || null},
    "page_end": ${chunk?.page_end || null},
    "location_label": "${chunk?.location_label || pageInfo}"
  },
  "proposed_aliases": [
    { "alias": "SYNONYM OR ABBREVIATION", "alias_type": "synonym" }
  ],
  "proposed_tags": ["tag1", "tag2"],
  "proposed_sections": ["Section A", "Section B"],
  "facts": [
    {
      "proposed_section_title": "SECTION NAME FROM TEMPLATE",
      "proposed_bullet": "Concise compressed bullet text",
      "evidence_text": "EXACT sentence(s) from source text",
      "citation_label": "${bookAbbrev}${pageInfo ? ' ' + pageInfo : ''}",
      "page_start": ${chunk?.page_start || null},
      "page_end": ${chunk?.page_end || null},
      "verification_status": "needs_review",
      "label_type": null,
      "notes": null,
      "possible_duplicate_of": null,
      "possible_conflict_with": null
    }
  ],
  "suggested_images": [
    {
      "section_title": "Imaging",
      "suggested_image_text": "Description of a figure/image mentioned in source",
      "caption": "Caption text",
      "citation_label": "${bookAbbrev}${pageInfo ? ' ' + pageInfo : ''}"
    }
  ]
}

Now convert the source text above into this JSON format. Output ONLY valid JSON.`
}
