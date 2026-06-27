# RadioBro — TODO / Future Improvements

## High Priority

### Content & Editor
- [ ] Rich inline citation assignment UI (assign citations to specific blocks without leaving the editor)
- [ ] Drag-and-drop block reordering within sections
- [ ] Drag-and-drop section reordering
- [ ] Table editor (visual table creation instead of raw JSON)
- [ ] Image assignment to specific sections from the Image Manager
- [ ] Cross-link article selector (search and select related articles from editor)
- [ ] Section visibility toggle (show/hide empty sections in reader)

### Ingestion & OCR Lab
- [x] Direct Claude API integration (via `ocr-lab-ai` Supabase Edge Function — key stays server-side)
- [x] OCR Lab: 6-panel workflow for bulk textbook import (copy-paste or auto AI mode)
- [x] OCR Lab: multi-article detection, per-fact review, publish with citation
- [ ] Batch ingestion across multiple source chunks for one article
- [ ] Re-run ingestion to append new facts to an existing article
- [ ] Auto-detect potential duplicates against existing article blocks during review

### Search
- [x] Supabase full-text search across article block content — `refresh_article_search_vector` RPC updates FTS on publish
- [x] Filter by region and adult/pediatric in SearchPage
- [ ] Search by citation (find articles citing a specific book)
- [ ] Search by modality (X-ray, CT, MRI, etc.)
- [ ] Autocomplete/typeahead in the main search bar

## Medium Priority

### Articles
- [ ] Article duplication / cloning
- [ ] Version history / change log
- [ ] Print-friendly article view
- [ ] PDF export
- [ ] Article comparison view (diff between draft and published)

### Source Management
- [x] PDF upload to private `source-pdfs` bucket (50 MB, signed URL download)
- [x] Per-document notes with inline editing in Source Library
- [ ] PDF viewer integrated with source chunk creation
- [ ] OCR-assisted text extraction from uploaded PDFs (via edge function)
- [ ] Source chunk search within a book
- [ ] Source chunk linking to multiple articles

### Review Center
- [ ] Batch approve/reject draft facts
- [ ] Verification table view (source → bullet → citation in a single table)
- [ ] Per-article review progress indicator

### UI / UX
- [ ] Dark mode
- [ ] Keyboard shortcuts (j/k navigation, / for search, n for new article)
- [ ] Mobile-optimized editor
- [ ] Pinned/starred articles on dashboard
- [ ] Article reading history / recently viewed

## Lower Priority

### Data & Export
- [ ] Full database export as zip (all articles as JSON + images)
- [ ] Import from Anki-style format
- [ ] Flashcard mode (hide content, show on click)
- [ ] Spaced repetition review mode

### Collaboration (if ever needed)
- [ ] Share specific articles (public read-only link)
- [ ] Multi-user support with role-based access

### AI Integration
- [ ] Auto-suggest aliases based on existing article content
- [ ] Auto-generate summary from section content
- [ ] Conflict detection: compare new draft facts against existing blocks automatically

### AI / Vector
- [ ] pgvector semantic search (embedding-based similarity across article content)
- [ ] Auto-suggest related articles based on content similarity
- [ ] Spaced repetition review mode with SM-2 scheduling
- [ ] Exam question generator (generate MCQs from article blocks)
- [ ] Radiopaedia cross-reference integration (search Radiopaedia for article title, link to case)
- [ ] PDF extraction via edge function (call PDF.js or Textract server-side, return OCR text)
- [ ] Advanced duplicate detection: compare new draft facts against existing blocks via embedding similarity
- [x] Direct Claude/GPT API integration via Supabase edge function (key stays server-side) — `ocr-lab-ai` function

## Known Limitations (MVP)

- Image upload requires manual linking to articles/sections after upload
- Section reordering is not drag-and-drop (must be done via order_index in DB for now)
- Source chunks are text-only; native PDF page viewing is not implemented
- No offline support
- Bundle is ~767 kB uncompressed — consider lazy-loading page components with React.lazy if startup time becomes noticeable
